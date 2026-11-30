(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Single-channel tint.
         *
         * Puts a scalar value through an input window (`window_low`/`window_high`) before
         * tinting it. A decoder normalizes against the range a file *declares*, so a channel
         * whose samples occupy only a fraction of that range arrives correct but unreadable;
         * the window recovers it as a live display transform. Defaults `0`/`1` are the identity.
         *
         * Channel selection is done by the upstream `sample` node (its `channelIndexes`).
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "single-channel";
            }

            static displayName() {
                return "Single Channel";
            }

            static description() {
                return "Maps a scalar value through an input window onto [0, 1], zeroes values below a threshold, and tints the result with a color. Alpha is the windowed value, or 1.0 when opaque is set.";
            }

            static paramSchemas() {
                return new Map();
            }

            static controlDefinitions() {
                return new Map([
                    // Red rather than magenta: an unconfigured layer is most often seen over the
                    // default white canvas backdrop, where magenta reads as an error state.
                    ["color", {
                        default: {
                            type: "color",
                            default: "#ff0000",
                            title: "Color"
                        },
                        accepts: (type) => type === "vec3"
                    }],
                    // Input window, in the decoder's normalized units. The range spans [-1,1]
                    // because signed sample formats normalize to [-1,1]. Setting window_high
                    // below window_low inverts the channel (what a WhiteIsZero plane wants).
                    ["window_low", {
                        default: {
                            type: "range_input",
                            default: 0,
                            min: -1,
                            max: 1,
                            step: 0.001,
                            title: "Window low"
                        },
                        accepts: (type) => type === "float"
                    }],
                    ["window_high", {
                        default: {
                            type: "range_input",
                            default: 1,
                            min: -1,
                            max: 1,
                            step: 0.001,
                            title: "Window high"
                        },
                        accepts: (type) => type === "float"
                    }],
                    // false (default): alpha = windowed value, for additive blending of several
                    // tinted channels. true: opaque alpha, for a lone grayscale layer.
                    ["opaque", {
                        default: {
                            type: "bool",
                            default: false,
                            title: "Opaque"
                        },
                        accepts: (type) => type === "bool"
                    }],
                    // Windowed values below this threshold are clamped to zero
                    ["threshold", {
                        default: {
                            type: "range",
                            default: 0,
                            min: 0,
                            max: 1,
                            step: 0.005,
                            title: "Threshold"
                        },
                        accepts: (type) => type === "float"
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["value", {
                        type: "float",
                        description: "Scalar channel value."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["value", {
                        type: "float",
                        description: "Windowed value in [0, 1], zeroed below the threshold."
                    }],
                    ["color", {
                        type: "vec4",
                        description: "Windowed value times the color; alpha is the windowed value, or 1.0 when opaque."
                    }],
                ]);
            }

            compile(context) {
                const n = (name) => context.uniqueName(this, name);
                const control = (name) => context.getControl(this, name);

                const fv = n("fv");
                const wlo = n("wlo");
                const wspan = n("wspan");
                const color = n("color");

                const statements = [`
float ${fv} = ${context.getInput(this, "value")};

// Input window -> [0,1]. A degenerate span would divide by zero and paint the
// whole layer; a negative one is a deliberate inversion and is left alone.
float ${wlo} = ${control("window_low").sample()};
float ${wspan} = ${control("window_high").sample()} - ${wlo};
${fv} = clamp((${fv} - ${wlo}) / (abs(${wspan}) < 1e-6 ? 1e-6 : ${wspan}), 0.0, 1.0);

if (${fv} < ${control("threshold").sample()}) {
    ${fv} = 0.0;
}

vec4 ${color} = vec4(${fv} * (${control("color").sample("1.0", "float")}), ${control("opaque").sample()} ? 1.0 : ${fv});
`];

                return {
                    statements: statements,
                    outputs: new Map([
                        ["value", { type: "float", expression: fv }],
                        ["color", { type: "vec4", expression: color }],
                    ]),
                };
            }

            static inputDocs() {
                return [
                    {
                        shape: new Map([
                            ["value", {
                                description: "Scalar channel value.",
                                types: [{ type: "float" }],
                            }],
                        ]),
                    },
                ];
            }

            static outputDocs() {
                return [
                    {
                        shape: new Map([
                            ["value", {
                                description: "Windowed value in [0, 1], zeroed below the threshold.",
                                types: [{ type: "float" }],
                            }],
                            ["color", {
                                description: "Windowed value times the color; alpha is the windowed value, or 1.0 when opaque.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("single_channel", {
        nodes: {
            src: {
                type: "sample",
                params: { sourceIndex: 0, channelIndexes: [0] },
            },
            channel: {
                type: "single-channel",
                inputs: { value: "src.value" },
            },
        },
        output: "channel.color",
    });

})(OpenSeadragon);
