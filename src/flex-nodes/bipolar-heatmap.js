(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Bi-polar heatmap: values around the middle are insignificant; low and high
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
                return "Diverging heatmap: maps values below and above a middle value to separate colors, with opacity given by the distance from the middle value and gated by a threshold.";
            }

            static paramSchemas() {
                return new Map();
            }

            static controlDefinitions() {
                return new Map([
                    ["colorHigh", {
                        default: { title: "Color High", type: "color", default: "#ff1000"},
                        accepts: (type) => type === "vec3",
                    }],
                    ["colorLow", {
                        default: { title: "Color Low", type: "color", default: "#01ff00" },
                        accepts: (type) => type === "vec3",
                    }],
                    ["middle_value", {
                        default: { title: "Middle Value", type: "range_input", default: 0.5, min: 0, max: 1, step: 0.001 },
                        accepts: (type) => type === "float",
                    }],
                    ["threshold", {
                        default: { title: "Threshold", type: "range_input", default: 0, min: 0, max: 1, step: 0.001 },
                        accepts: (type) => type === "float",
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["value", {
                        type: "float",
                        description: "Diverging scalar value in [0, 1]."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "Low or high color with alpha = distance from the middle value; transparent near the middle value or below the threshold."
                    }],
                ]);
            }

            compile(context) {
                const n = (name) => context.uniqueName(this, name);
                const control = (name) => context.getControl(this, name);

                const value = n("value");
                const color = n("color");
                const middleValue = n("middle_value");
                const distance = n("distance");

                const statements = [`
float ${value} = clamp(${context.getInput(this, "value")}, 0.0, 1.0);
float ${middleValue} = ${control("middle_value").sample(value, "float")};

vec4 ${color} = vec4(0.0);

if (!close(${value}, ${middleValue})) {
    if (${value} < ${middleValue}) {
        float ${distance} = abs(${middleValue} - ${value}) / (${middleValue});
        if (${distance} > ${control("threshold").sample(value, "float")}) {
            ${color} = vec4(${control("colorLow").sample(value, "float")}, ${distance});
        }
    } else {
        float ${distance} = abs(${middleValue} - ${value}) / (1.0 - ${middleValue});
        if (${distance} > ${control("threshold").sample(value, "float")}) {
            ${color} = vec4(${control("colorHigh").sample(value, "float")}, ${distance});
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
                                types: [{ type: "float" }],
                                description: "Diverging scalar value in [0, 1].",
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
                                types: [{ type: "vec4" }],
                                description: "Low or high color with alpha = distance from the middle value; transparent near the middle value or below the threshold.",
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
            bipolar_heatmap: {  // eslint-disable-line camelcase
                type: "bipolar-heatmap",
                inputs: { value: "src.value" },

            },
        },
        output: "bipolar_heatmap.color",
    });

})(OpenSeadragon);
