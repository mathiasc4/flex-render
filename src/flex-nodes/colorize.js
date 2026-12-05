(function($) {
    $.FlexRenderer.ShaderNodeClassRegistry.register(
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "colorize";
            }

            static displayName() {
                return "Colorize";
            }

            static description() {
                return "Converts a scalar value and alpha inputs from the range [0.0; 1.0] into a vec4 color.";
            }

            static paramSchemas() {
                return new Map([
                    ["grayscale", {
                        title: "Grayscale",
                        type: "boolean",
                        default: false,
                    }],
                ]);
            }

            static controlDefinitions() {
                return new Map([
                    ["color", {
                        default: {
                            title: "Color",
                            type: "color",
                            default: "#00ffff",
                        },
                        accepts: (type) => type === "vec3",
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["value", {
                        type: "float",
                        description: "Scalar intensity used to scale the selected color."
                    }],
                    ["alpha", {
                        type: "float",
                        description: "Opacity value used as the alpha of the output color."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "RGBA color produced as vec4(color * value, alpha)."
                    }]
                ]);
            }

            compile(context) {
                const params = this.params;

                const grayscale = params.grayscale;

                const value = context.getInput(this, "value");
                const alpha = context.getInput(this, "alpha");

                const outputName = context.uniqueName(this, "color");

                const color = grayscale ? "vec3(1.0)" : context.getControl(this, "color").sample(value, "float");

                const statements = [
                    `vec4 ${outputName} = vec4((${color}) * ${value}, ${alpha});`,
                ];

                const outputs = new Map([
                    ["color", {
                        type: "vec4",
                        expression: outputName,
                    }],
                ]);

                return {
                    statements: statements,
                    outputs: outputs,
                };
            }

            static inputDocs() {
                return [
                    {
                        shape: new Map([
                            ["value", {
                                description: "Scalar intensity used to scale the selected color.",
                                types: [{ type: "float" }],
                            }],
                            ["alpha", {
                                description: "Opacity value used as the alpha of the output color.",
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
                                description: "RGBA color produced as vec4(color * value, alpha).",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );
})(OpenSeadragon);
