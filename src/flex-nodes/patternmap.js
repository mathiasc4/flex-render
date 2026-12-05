(function($) {
    /**
     * Pattern node.
     *
     * Shows an incoming color only where a configurable pattern (grid / diagonal / crosshatch /
     * dots) is opaque, so the underlying slide and other overlays show through the gaps.
     * The former "patternmap" layer is heatmap -> pattern.
     *
     * Pattern coordinates live in screen-pixel space, anchored to the bound tiledImage's
     * origin: the pattern pans with the slide, but its on-screen period and line thickness are
     * independent of zoom.
     *
     * Niche controls (offset_x, offset_y, rotation) are non-interactive by default — they are
     * mainly for de-conflicting stacked pattern layers. Flip them to interactive=true in the
     * node's `controls` config when alignment matters.
     */

    const toFloat = (n) => $.FlexRenderer.ShaderLayer.toShaderFloatString(n, 0, 5);

    function denormalized(control) {
        return `mix(${toFloat(control.params.min)}, ${toFloat(control.params.max)}, ${control.sample()})`;
    }

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "pattern";
            }

            static displayName() {
                return "Pattern";
            }

            static description() {
                return "Shows an incoming color only through a sparse pattern (grid / diagonal / crosshatch / dots) so the underlying slide remains visible. Pattern spacing and line width are in CSS pixels and stay constant under zoom and devicePixelRatio.";
            }

            static paramSchemas() {
                return new Map();
            }

            static controlDefinitions() {
                return new Map([
                    ["pattern_type", {
                        default: {
                            type: "select",
                            default: 0,
                            title: "Pattern: ",
                            options: [
                                { value: 0, label: "Grid" },
                                { value: 1, label: "Diagonal" },
                                { value: 2, label: "Crosshatch" },
                                { value: 3, label: "Dots" }
                            ]
                        },
                        accepts: (type) => type === "int"
                    }],
                    ["spacing", {
                        default: { type: "range_input", default: 16, min: 4, max: 128, step: 1, title: "Spacing (screen px): " },
                        accepts: (type) => type === "float"
                    }],
                    ["line_width", {
                        default: { type: "range_input", default: 1.5, min: 0.5, max: 10, step: 0.5, title: "Line width (screen px): " },
                        accepts: (type) => type === "float"
                    }],
                    ["offset_x", {
                        default: { type: "range_input", interactive: false, default: 0, min: -128, max: 128, step: 1, title: "Offset X (screen px): " },
                        accepts: (type) => type === "float"
                    }],
                    ["offset_y", {
                        default: { type: "range_input", interactive: false, default: 0, min: -128, max: 128, step: 1, title: "Offset Y (screen px): " },
                        accepts: (type) => type === "float"
                    }],
                    ["rotation", {
                        default: { type: "range", interactive: false, default: 0, min: 0, max: 360, step: 1, title: "Rotation (deg): " },
                        accepts: (type) => type === "float"
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["value", {
                        type: "vec4",
                        description: "Color to show through the pattern."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "Input color with alpha multiplied by the pattern coverage."
                    }],
                ]);
            }

            compile(context) {
                const n = (name) => context.uniqueName(this, name);
                const control = (name) => context.getControl(this, name);

                const fnAlpha = n("pattern_alpha");

                // Pattern alpha at fragment.
                //   kind     - 0 grid, 1 diagonal, 2 crosshatch, 3 dots
                //   coord    - rotated/offset coordinate in framebuffer pixels
                //   spacing  - pattern period in framebuffer pixels
                //   halfW    - half line width / dot half-thickness in framebuffer pixels
                // All distances are in screen pixels, so the smoothstep feather is just fwidth()
                // (~1 fragment): a stable single-pixel-wide AA edge regardless of zoom.
                const definitions = [`
    float ${fnAlpha}(int kind, vec2 coord, float spacing, float halfW) {
        if (kind == 0) {
            vec2 m = mod(coord, spacing);
            vec2 d = min(m, spacing - m);
            float dist = min(d.x, d.y);
            float feather = max(fwidth(dist), 1e-4);
            return 1.0 - smoothstep(halfW - feather, halfW + feather, dist);
        } else if (kind == 1) {
            float u = (coord.x + coord.y) * 0.70710678;
            float m = mod(u, spacing);
            float dist = min(m, spacing - m);
            float feather = max(fwidth(dist), 1e-4);
            return 1.0 - smoothstep(halfW - feather, halfW + feather, dist);
        } else if (kind == 2) {
            float u = (coord.x + coord.y) * 0.70710678;
            float v = (coord.x - coord.y) * 0.70710678;
            float mu = mod(u, spacing);
            float mv = mod(v, spacing);
            float du = min(mu, spacing - mu);
            float dv = min(mv, spacing - mv);
            float fu = max(fwidth(du), 1e-4);
            float fv = max(fwidth(dv), 1e-4);
            float a1 = 1.0 - smoothstep(halfW - fu, halfW + fu, du);
            float a2 = 1.0 - smoothstep(halfW - fv, halfW + fv, dv);
            return max(a1, a2);
        } else {
            // Dots: distance to nearest grid intersection; radius scaled up from
            // halfW so dots are clearly visible at default line widths.
            vec2 m = mod(coord, spacing) - spacing * 0.5;
            float dist = length(m);
            float radius = halfW * 2.0;
            float feather = max(fwidth(dist), 1e-4);
            return 1.0 - smoothstep(radius - feather, radius + feather, dist);
        }
    }
    `];

                const value = n("value");
                const dps = n("dps");
                const spacing = n("spacing");
                const halfWidth = n("half_width");
                const offsetX = n("offset_x");
                const offsetY = n("offset_y");
                const angle = n("angle");
                const coord = n("coord");
                const cs = n("cs");
                const sn = n("sn");
                const rotated = n("rotated");
                const coverage = n("coverage");
                const color = n("color");

                // fwidth() inside the pattern helper is evaluated unconditionally, outside any branch.
                const statements = [`
    vec4 ${value} = ${context.getInput(this, "value")};

    // spacing / line_width / offsets are configured in CSS px, but the coordinates below are
    // framebuffer px, so lift them through devicePixelScale. The pattern rotates, so spacing and
    // line width must be single numbers: they take the x scale. Offsets take their own axis.
    vec2 ${dps} = max(devicePixelScale, vec2(1e-6));
    float ${spacing} = max(${denormalized(control("spacing"))}, 1.0) * ${dps}.x;
    float ${halfWidth} = ${denormalized(control("line_width"))} * 0.5 * ${dps}.x;
    float ${offsetX} = ${denormalized(control("offset_x"))} * ${dps}.x;
    float ${offsetY} = ${denormalized(control("offset_y"))} * ${dps}.y;
    float ${angle} = ${denormalized(control("rotation"))} * 0.017453292519943295;

    // Framebuffer-pixel coords anchored to the bound tiledImage origin. Subtracting imageOriginPx
    // keeps the pattern panning with the slide; not dividing by pixelSize keeps it zoom-stable.
    vec2 ${coord} = (gl_FragCoord.xy - imageOriginPx) - vec2(${offsetX}, ${offsetY});
    float ${cs} = cos(${angle});
    float ${sn} = sin(${angle});
    vec2 ${rotated} = vec2(${cs} * ${coord}.x - ${sn} * ${coord}.y,
                           ${sn} * ${coord}.x + ${cs} * ${coord}.y);

    float ${coverage} = ${fnAlpha}(${control("pattern_type").sample()}, ${rotated}, ${spacing}, ${halfWidth});
    vec4 ${color} = vec4(${value}.rgb, ${value}.a * ${coverage});
    `];

                return {
                    definitions: definitions,
                    statements: statements,
                    outputs: new Map([
                        ["color", { type: "vec4", expression: color }],
                    ]),
                };
            }

            static inputDocs() {
                return [
                    {
                        shape: new Map([
                            ["value", {
                                description: "Color to show through the pattern.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }

            static outputDocs() {
                return [
                    {
                        shape: new Map([
                            ["color", {
                                description: "Input color with alpha multiplied by the pattern coverage.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    // Heatmap rendered through a pattern; the heatmap node supplies color/threshold/inverse.
    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("patternmap", {
        nodes: {
            src: {
                type: "sample",
                params: { sourceIndex: 0, channelIndexes: [0] },
            },
            heatmap: {
                type: "heatmap",
                inputs: { value: "src.value" },
                controls: { color: "#fff700" },
            },
            pattern: {
                type: "pattern",
                inputs: { value: "heatmap.color" },
            },
        },
        output: "pattern.color",
    });

/**
 * Three overlapping class memberships, each heatmap → pattern with its own pattern, spacing and
 * phase, stacked with over nodes (core on top). The node-graph counterpart of the shader gallery's
 * "Three classes, stacked patterns": a group of three patternmap layers blended source-over.
 * Source slots 0, 1 and 2 are the stroma, invasive-margin and core class fields.
 */
$.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("patternmap-stack", {
    nodes: {
        stroma_src: {  // eslint-disable-line camelcase
            type: "sample",
            params: { sourceIndex: 0, channelIndexes: [0] },
        },
        stroma: {
            type: "heatmap",
            inputs: { value: "stroma_src.value" },
            controls: { color: "#2e7d32", threshold: 30 },
        },
        stroma_pattern: {  // eslint-disable-line camelcase
            type: "pattern",
            inputs: { value: "stroma.color" },
            controls: { pattern_type: 1, spacing: 18, line_width: 1.5, rotation: 0 },  // eslint-disable-line camelcase
        },

        invasive_src: {  // eslint-disable-line camelcase
            type: "sample",
            params: { sourceIndex: 1, channelIndexes: [0] },
        },
        invasive: {
            type: "heatmap",
            inputs: { value: "invasive_src.value" },
            controls: { color: "#ef6c00", threshold: 28 },
        },
        invasive_pattern: {  // eslint-disable-line camelcase
            type: "pattern",
            inputs: { value: "invasive.color" },
            controls: { pattern_type: 2, spacing: 22, line_width: 2, offset_x: 7 },  // eslint-disable-line camelcase
        },

        core_src: {  // eslint-disable-line camelcase
            type: "sample",
            params: { sourceIndex: 2, channelIndexes: [0] },
        },
        core: {
            type: "heatmap",
            inputs: { value: "core_src.value" },
            controls: { color: "#ad1457", threshold: 26 },
        },
        core_pattern: {  // eslint-disable-line camelcase
            type: "pattern",
            inputs: { value: "core.color" },
            controls: { pattern_type: 3, spacing: 14, line_width: 2.5 },  // eslint-disable-line camelcase
        },

        // The gallery group's order: stroma at the bottom, then invasive margin, core on top.
        invasive_over_stroma: {  // eslint-disable-line camelcase
            type: "over",
            inputs: { top: "invasive_pattern.color", bottom: "stroma_pattern.color" },
        },
        core_over_rest: {  // eslint-disable-line camelcase
            type: "over",
            inputs: { top: "core_pattern.color", bottom: "invasive_over_stroma.color" },
        },
    },
    output: "core_over_rest.color",
});

})(OpenSeadragon);
