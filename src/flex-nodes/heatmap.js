(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "heatmap";
            }

            static displayName() {
                return "Heatmap";
            }

            static description() {
                return "Encode data values as opacity.";
            }

            static paramSchemas() {
                return new Map();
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
                    ["threshold", {
                        default: {
                            title: "Threshold",
                            type: "range_input",
                            default: 1,
                            min: 1,
                            max: 100,
                            step: 1,
                        },
                        accepts: (type) => type === "float",
                    }],
                    ["inverse", {
                        default: {
                            title: "Invert",
                            type: "bool",
                            default: false,
                        },
                        accepts: (type) => type === "bool",
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["value", {
                        type: "float",
                        description: "Data value to be encoded."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "RGBA color produced as vec4(color, value)."
                    }],
                ]);
            }

            compile(context) {
                const value = context.getInput(this, "value");

                const outputName = context.uniqueName(this, "color");

                const color = context.getControl(this, "color").sample(value, "float");
                const threshold = context.getControl(this, "threshold").sample(value, "float");
                const inverse = context.getControl(this, "inverse").sample(value, "bool");

                const valueName = context.uniqueName(this, "value");
                const showsName = context.uniqueName(this, "shows");

                const statements = [`
float ${valueName} = ${value};
bool ${showsName} = ${valueName} >= ${threshold};

if (${inverse}) {
    if (!${showsName}) {
        ${showsName} = true;
        ${valueName} = 1.0;
    } else {
        ${valueName} = 1.0 - ${valueName};
    }
}

vec4 ${outputName};

if (${showsName}) {
    ${outputName} = vec4(${color}, ${valueName});
} else {
    ${outputName} = vec4(0.0);
}
`];

                const outputs = new Map([
                    ["color", {
                        type: "vec4",
                        expression: outputName,
                    }]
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
                                description: "Data value to be encoded.",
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
                                description: "RGBA color produced as vec4(color, value).",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register(
        "heatmap",
        {
            nodes: {
                src: {
                    type: "sample",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0],
                        mode: 0,
                    },
                },
                heatmap: {
                    type: "heatmap",
                    inputs: { value: "src.value" },
                    controls: { color: "#fff700" },
                }
            },
            output: "heatmap.color",
        },
    );

})(OpenSeadragon);
