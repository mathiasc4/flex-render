(function ($) {

    const channelTypeDocs = Object.freeze([1, 2, 3, 4].map(count => Object.freeze({
        type: count === 1 ? "float" : `vec${count}`,
        conditions: Object.freeze([`channelIndexes.length === ${count}`]),
    })));

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Interactive fisheye lens sampling.
         *
         * Samples one source through a screen-space fisheye lens.
         * The lens is active while the configured mouse button is held down or,
         * with `buttonMask: -1`, whenever the pointer is inside and uses
         * FlexRenderer interaction uniforms as its input state.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "fisheye-lens-sample";
            }

            static displayName() {
                return "Fisheye Lens Sample";
            }

            static description() {
                return "Samples one to four numeric channels from one source slot through a screen-space fisheye lens and returns float, vec2, vec3, or vec4.";
            }

            static paramSchemas() {
                return new Map([
                    ["sourceIndex", {
                        title: "Source Index",
                        type: "integer",
                        minimum: 0,
                        default: 0,
                    }],
                    ["channelIndexes", {
                        title: "Channel Indexes",
                        type: "array",
                        itemSchema: {
                            type: "integer",
                            minimum: 0,
                            default: 0,
                        },
                        minItemCount: 1,
                        maxItemCount: 4,
                        default: [0, 1, 2, 3],
                    }],
                ]);
            }

            static controlDefinitions() {
                return new Map([
                    ["radiusPx", {
                        default: {
                            title: "Radius px",
                            type: "range_input",
                            default: 160,
                            min: 20,
                            max: 800,
                            step: 1,
                        },
                        accepts: (type) => type === "float"
                    }],
                    ["zoom", {
                        default: {
                            title: "Zoom",
                            type: "range_input",
                            default: 3,
                            min: 1,
                            max: 8,
                            step: 0.1,
                        },
                        accepts: (type) => type === "float"
                    }],
                    ["featherPx", {
                        default: {
                            title: "Feather px",
                            type: "range_input",
                            default: 40,
                            min: 0,
                            max: 250,
                            step: 1,
                        },
                        accepts: (type) => type === "float"
                    }],
                    ["falloffPower", {
                        default: {
                            title: "Falloff",
                            type: "range_input",
                            default: 1.5,
                            min: 0.25,
                            max: 5,
                            step: 0.05,
                        },
                        accepts: (type) => type === "float"
                    }],
                    ["buttonMask", {
                        default: {
                            title: "Button",
                            type: "select",
                            default: -1,
                            options: [
                                // Negative sentinel: 0 already means "any button, but some button".
                                { value: -1, label: "None (hover)" },
                                { value: 0, label: "Any" },
                                { value: 1, label: "Primary" },
                                { value: 2, label: "Secondary" },
                                { value: 4, label: "Auxiliary" }
                            ]
                        },
                        accepts: (type) => type === "int",
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                const channelCount = params.channelIndexes.length;

                return new Map([
                    ["value", {
                        type: channelCount === 1 ? "float" : `vec${channelCount}`,
                        description: "Sampled source value assembled from the configured channel indexes."
                    }],
                ]);
            }

            static resolveSourceSlots(params) {
                const sourceIndex = params.sourceIndex;

                const sampledChannels = new Set(params.channelIndexes);

                return new Map([
                    [sourceIndex, {
                        sampledChannels: sampledChannels,
                    }],
                ]);
            }

            compile(context) {
                const params = this.params;

                const sourceIndex = params.sourceIndex;
                const channelIndexes = params.channelIndexes;

                const outputType = this.outputPorts.get("value").type;
                const outputName = context.uniqueName(this, "value");

                const sourceDimensions = context.getSourceDimensions(sourceIndex);

                const radiusPx = context.getControl(this, "radiusPx").sample();
                const zoom = context.getControl(this, "zoom").sample();
                const featherPx = context.getControl(this, "featherPx").sample();
                const falloffPower = context.getControl(this, "falloffPower").sample();

                const buttonMask = context.getControl(this, "buttonMask").sample();

                const rangeValueFnName = context.uniqueName(this, "range_value");
                const fisheyeUvFnName = context.uniqueName(this, "fisheye_uv");
                const sampleFnName = context.uniqueName(this, "sample");

                const definitions = [`
float ${rangeValueFnName}(float normalizedValue, float minValue, float maxValue) {
    return mix(minValue, maxValue, clamp(normalizedValue, 0.0, 1.0));
}
`,
`
vec2 ${fisheyeUvFnName}(
    vec2 sourceUv,
    vec2 pointPx,
    vec2 centerPx,
    vec2 textureSizePx,
    float radiusPx,
    float zoomAmount,
    float featherPx,
    float falloffPower
) {
    float radius = max(radiusPx, 1.0);
    float zoomSafe = max(zoomAmount, 1.0);
    float falloffSafe = max(falloffPower, 0.01);
    float feather = clamp(featherPx, 0.0, radius);

    vec2 deltaPx = pointPx - centerPx;
    float distancePx = length(deltaPx);

    if (distancePx >= radius || zoomSafe <= 1.0001) {
        return sourceUv;
    }

    float normalizedDistance = clamp(distancePx / radius, 0.0, 1.0);

    // At the center, sample roughly 1 / zoomAmount as far from the center.
    // At the edge, return to normal sampling so the lens remains continuous.
    float localZoom = mix(zoomSafe, 1.0, pow(normalizedDistance, falloffSafe));
    vec2 warpedPointPx = centerPx + (deltaPx / localZoom);

    if (feather > 0.001) {
        float edgeBlend = smoothstep(max(0.0, radius - feather), radius, distancePx);
        warpedPointPx = mix(warpedPointPx, pointPx, edgeBlend);
    }

    vec2 safeTextureSize = max(textureSizePx, vec2(1.0));
    vec2 uvOffset = (warpedPointPx - pointPx) / safeTextureSize;

    return clamp(sourceUv + uvOffset, vec2(0.0), vec2(1.0));
}
`,
`
${outputType} ${sampleFnName}() {
    vec2 pointPx = gl_FragCoord.xy;
    vec2 sourceUv = v_texture_coords;

    float radiusPx = ${rangeValueFnName}(${radiusPx}, 20.0, 800.0);
    float zoomAmount = ${rangeValueFnName}(${zoom}, 1.0, 8.0);
    float featherPx = ${rangeValueFnName}(${featherPx}, 0.0, 250.0);
    float falloffPower = ${rangeValueFnName}(${falloffPower}, 0.25, 5.0);

    int activeButtons = fr_interaction_active_buttons();
    int requiredButtonMask = ${buttonMask};

    // 0 = any button, but some button. -1 = hover, no button required at all.
    bool buttonMatches = requiredButtonMask < 0 ?
        true :
        (requiredButtonMask == 0 ?
            activeButtons != 0 :
            ((activeButtons & requiredButtonMask) != 0));

    bool lensActive =
        fr_interaction_enabled() &&
        fr_interaction_pointer_inside() &&
        buttonMatches;

    if (lensActive) {
        vec2 textureSizePx = vec2(
            float(${sourceDimensions}.x),
            float(${sourceDimensions}.y)
        );

        vec2 centerPx = fr_interaction_pointer_position_px();

        vec2 fisheyeUv = ${fisheyeUvFnName}(
            sourceUv,
            pointPx,
            centerPx,
            textureSizePx,
            radiusPx,
            zoomAmount,
            featherPx,
            falloffPower
        );

        return ${context.sampleSourceChannels(sourceIndex, channelIndexes, "fisheyeUv")};
    }

    return ${context.sampleSourceChannels(sourceIndex, channelIndexes)};
}
`,];

                const statements = [
                    `${outputType} ${outputName} = ${sampleFnName}();`,
                ];

                const outputs = new Map([
                    ["value", {
                        type: outputType,
                        expression: outputName,
                    }],
                ]);

                return {
                    definitions: definitions,
                    statements: statements,
                    outputs: outputs,
                };
            }

            static outputDocs() {
                return [
                    {
                        shape: new Map([
                            ["value", {
                                description: "Sampled source value assembled from the configured channel indexes.",
                                types: channelTypeDocs,
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("fisheye-lens", {
        nodes: {
            fisheye: {
                type: "fisheye-lens-sample",
                params: { sourceIndex: 0, channelIndexes: [0, 1, 2, 3] },
            },
        },
        output: "fisheye.value",
    });

})(OpenSeadragon);
