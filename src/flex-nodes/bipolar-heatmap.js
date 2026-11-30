(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Bi-polar heatmap: values around the middle (0.5) are insignificant; low and high
         * values are significant and get their own colors. The distance from the middle is
         * encoded in opacity.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "bipolar-heatmap";
            }

            static displayName() {
                return "Bi-polar Heatmap";
            }

            static description() {
                return "Diverging heatmap: maps values below and above 0.5 to separate colors, with opacity given by the distance from 0.5 and gated by a threshold.";
            }

            static paramSchemas() {
                return new Map();
            }

            static controlDefinitions() {
                return new Map([
                    ["colorHigh", {
                        default: { type: "color", default: "#ff1000", title: "Color High: " },
                        accepts: (type) => type === "vec3",
                    }],
                    ["colorLow", {
                        default: { type: "color", default: "#01ff00", title: "Color Low: " },
                        accepts: (type) => type === "vec3",
                    }],
                    ["threshold", {
                        default: { type: "range_input", default: 1, min: 1, max: 100, step: 1, title: "Threshold: " },
                        accepts: (type) => type === "float",
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["value", {
                        type: "float",
                        description: "Diverging scalar value in [0, 1], centered at 0.5."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "Low or high color with alpha = distance from 0.5; transparent near 0.5 or below the threshold."
                    }],
                ]);
            }

            compile(context) {
                const n = (name) => context.uniqueName(this, name);
                const control = (name) => context.getControl(this, name);

                const chan = n("chan");
                const color = n("color");

                const statements = [`
float ${chan} = ${context.getInput(this, "value")};
vec4 ${color} = vec4(0.0);

if (!close(${chan}, .5)) {
    if (${chan} < .5) {
        ${chan} = 1.0 - ${chan} * 2.0;
        if (${chan} > ${control("threshold").sample(chan, "float")}) {
            ${color} = vec4(${control("colorLow").sample(chan, "float")}, ${chan});
        }
    } else {
        ${chan} = (${chan} - 0.5) * 2.0;
        if (${chan} > ${control("threshold").sample(chan, "float")}) {
            ${color} = vec4(${control("colorHigh").sample(chan, "float")}, ${chan});
        }
    }
}
`];

                return {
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
                                description: "Diverging scalar value in [0, 1], centered at 0.5.",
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
                            ["color", {
                                description: "Low or high color with alpha = distance from 0.5; transparent near 0.5 or below the threshold.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("bipolar-heatmap", {
        nodes: {
            src: {
                type: "sample",
                params: { sourceIndex: 0, channelIndexes: [0] },
            },
            heatmap: {
                type: "bipolar-heatmap",
                inputs: { value: "src.value" },
            },
        },
        output: "heatmap.color",
    });

})(OpenSeadragon);
