(function($) {

    // Fixed compile-time bound; the runtime block_size chooses the active neighborhood inside it.
    // block_size max = 11 -> radius max = 5
    const MAX_RADIUS = 5;

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Local adaptive thresholding with a mean or Gaussian-weighted neighborhood.
         *
         * Samples its source itself: the neighborhood size is a runtime control, so it
         * cannot be fed through fixed input ports.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "adaptive-threshold";
            }

            static displayName() {
                return "Adaptive Threshold";
            }

            static description() {
                return "Samples one scalar channel, computes a local statistic over a square source-pixel neighborhood (uniform or approximately Gaussian weighted) and compares the center sample against localStat - C.";
            }

            static paramSchemas() {
                return new Map([
                    ["sourceIndex", {
                        title: "Source Index",
                        type: "integer",
                        minimum: 0,
                        default: 0,
                    }],
                    ["channelIndex", {
                        title: "Channel Index",
                        type: "integer",
                        minimum: 0,
                        default: 0,
                    }],
                ]);
            }

            static controlDefinitions() {
                return new Map([
                    // OpenCV-like block size, odd only
                    ["block_size", {
                        default: {
                            type: "range_input",
                            default: 5,
                            min: 3,
                            max: 11,
                            step: 2,
                            title: "Block size"
                        },
                        accepts: (type) => type === "float"
                    }],
                    // Subtracted from local statistic: threshold = local - C
                    ["c_value", {
                        default: {
                            type: "range_input",
                            default: 0.03,
                            min: -0.5,
                            max: 0.5,
                            step: 0.001,
                            title: "C"
                        },
                        accepts: (type) => type === "float"
                    }],
                    // false = mean, true = gaussian-weighted
                    ["gaussian", {
                        default: {
                            type: "bool",
                            default: false,
                            title: "Gaussian"
                        },
                        accepts: (type) => type === "bool"
                    }],
                    // false = BINARY, true = BINARY_INV
                    ["invert", {
                        default: {
                            type: "bool",
                            default: false,
                            title: "Invert"
                        },
                        accepts: (type) => type === "bool"
                    }],
                    ["fg_color", {
                        default: {
                            type: "color",
                            default: "#ffffff",
                            title: "Foreground"
                        },
                        accepts: (type) => type === "vec3"
                    }],
                    ["bg_color", {
                        default: {
                            type: "color",
                            default: "#000000",
                            title: "Background"
                        },
                        accepts: (type) => type === "vec3"
                    }],
                ]);
            }

            static resolveSourceSlots(params) {
                return new Map([
                    [params.sourceIndex, {
                        sampledChannels: new Set([params.channelIndex]),
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["mask", {
                        type: "float",
                        description: "1.0 where the center sample passes the local threshold, 0.0 elsewhere (inverted when invert is set)."
                    }],
                    ["color", {
                        type: "vec4",
                        description: "Opaque foreground color where the mask is set, background color elsewhere."
                    }],
                ]);
            }

            compile(context) {
                const n = (name) => context.uniqueName(this, name);
                const control = (name) => context.getControl(this, name);

                const sourceIndex = this.params.sourceIndex;
                const channelIndex = this.params.channelIndex;
                const sampleAt = (uvExpr) => context.sampleSourceChannel(sourceIndex, channelIndex, uvExpr);

                const fnWeight = n("weight");

                const definitions = [`
float ${fnWeight}(in float dx, in float dy, in float radius, in bool gaussianMode) {
    if (!gaussianMode) {
        return 1.0;
    }

    // Approximate Gaussian window from radius.
    float sigma = max(radius * 0.5, 0.8);
    float rr = dx * dx + dy * dy;
    return exp(-rr / (2.0 * sigma * sigma));
}
`];

                // v_texture_coords belongs to the full-screen second pass, while the source
                // neighbourhood is expressed in source-image pixels. pixelSize is supplied by
                // the drawer as screen pixels per source pixel; convert that distance to
                // normalized framebuffer coordinates. Using only the texture size would make the
                // window screen-sized and produce a flat class when the source is downsampled.
                const dims = context.getSourceDimensions(sourceIndex);

                const texelSize = n("texel_size");
                const blockSize = n("block_size");
                const radius = n("radius");
                const center = n("center");
                const sum = n("sum");
                const wsum = n("wsum");
                const iy = n("iy");
                const ix = n("ix");
                const dx = n("dx");
                const dy = n("dy");
                const uv = n("uv");
                const s = n("s");
                const w = n("w");
                const localStat = n("local_stat");
                const cValue = n("c_value");
                const mask = n("mask");
                const color = n("color");

                const statements = [`
vec2 ${texelSize} = max(pixelSize, 0.000001) / vec2(float(${dims}.x), float(${dims}.y));

// range_input controls arrive normalized to [0, 1]; restore their declared ranges.
float ${blockSize} = mix(3.0, 11.0, ${control("block_size").sample()});
float ${radius} = floor(${blockSize} * 0.5);
float ${center} = ${sampleAt("v_texture_coords")};

float ${sum} = 0.0;
float ${wsum} = 0.0;

for (int ${iy} = -${MAX_RADIUS}; ${iy} <= ${MAX_RADIUS}; ${iy}++) {
    for (int ${ix} = -${MAX_RADIUS}; ${ix} <= ${MAX_RADIUS}; ${ix}++) {
        float ${dx} = float(${ix});
        float ${dy} = float(${iy});

        if (abs(${dx}) <= ${radius} && abs(${dy}) <= ${radius}) {
            vec2 ${uv} = v_texture_coords + vec2(${dx}, ${dy}) * ${texelSize};
            float ${s} = ${sampleAt(uv)};
            float ${w} = ${fnWeight}(${dx}, ${dy}, ${radius}, ${control("gaussian").sample()});

            ${sum} += ${s} * ${w};
            ${wsum} += ${w};
        }
    }
}

float ${localStat} = (${wsum} > 0.0) ? (${sum} / ${wsum}) : ${center};
float ${cValue} = mix(-0.5, 0.5, ${control("c_value").sample()});
float ${mask} = step(${localStat} - ${cValue}, ${center});

if (${control("invert").sample()}) {
    ${mask} = 1.0 - ${mask};
}

vec4 ${color} = vec4(mix(${control("bg_color").sample()}, ${control("fg_color").sample()}, ${mask}), 1.0);
`];

                return {
                    definitions: definitions,
                    statements: statements,
                    outputs: new Map([
                        ["mask", { type: "float", expression: mask }],
                        ["color", { type: "vec4", expression: color }],
                    ]),
                };
            }

            static outputDocs() {
                return [
                    {
                        shape: new Map([
                            ["mask", {
                                description: "1.0 where the center sample passes the local threshold, 0.0 elsewhere (inverted when invert is set).",
                                types: [{ type: "float" }],
                            }],
                            ["color", {
                                description: "Opaque foreground color where the mask is set, background color elsewhere.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register(
        "adaptive_threshold",
        {
            nodes: {
                adaptive_threshold: {  // eslint-disable-line camelcase
                    type: "adaptive-threshold",
                    params: { sourceIndex: 0, channelIndex: 0 },
                },
            },
            output: "adaptive_threshold.color",
        },
    );

})(OpenSeadragon);
