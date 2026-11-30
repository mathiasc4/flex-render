(function ($) {

    const channelCountTypeDocs = Object.freeze([1, 2, 3, 4].map(count => Object.freeze({
        type: count === 1 ? "float" : `vec${count}`,
        conditions: Object.freeze([`channelCount === ${count}`]),
    })));

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "gamma";
            }

            static displayName() {
                return "Gamma";
            }

            static description() {
                return "Applies a gamma filter to a color.";
            }

            static paramSchemas() {
                return new Map([
                    ["channelCount", {
                        title: "Channel Count",
                        type: "integer",
                        minimum: 1,
                        maximum: 4,
                        default: 1,
                    }],
                ]);
            }

            static controlDefinitions() {
                return new Map([
                    ["gamma", {
                        default: {
                            title: "Gamma",
                            type: "range_input",
                            min: 0.01,
                            max: 10,
                            step: 0.01,
                            default: 1,
                        },
                        accepts: (type) => type === "float",
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                const channelCount = params.channelCount;

                return new Map([
                    ["value", {
                        type: channelCount === 1 ? "float" : `vec${channelCount}`,
                        description: "Value to apply a gamma filter to."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                const channelCount = params.channelCount;

                return new Map([
                    ["adjusted", {
                        type: channelCount === 1 ? "float" : `vec${channelCount}`,
                        description: "Value with gamma filter applied."
                    }],
                ]);
            }

            compile(context) {
                const value = context.getInput(this, "value");

                const outputType = this.outputPorts.get("adjusted").type;
                const outputName = context.uniqueName(this, "adjusted");

                const gamma = `mix(0.01, 10.0, ${context.getControl(this, "gamma").sample()})`;

                const statements = [
                    `${outputType} ${outputName} = pow(max(${value}, ${outputType}(0.0)), ${outputType}(1.0 / ${gamma}));`,
                ];

                const outputs = new Map([
                    ["adjusted", {
                        type: outputType,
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
                                description: "Value to apply a gamma filter to.",
                                types: channelCountTypeDocs,
                            }],
                        ]),
                    },
                ];
            }

            static outputDocs() {
                return [
                    {
                        shape: new Map([
                            ["adjusted", {
                                description: "Value with gamma filter applied.",
                                types: channelCountTypeDocs,
                            }],
                        ]),
                    },
                ];
            }
        }
    );

})(OpenSeadragon);
