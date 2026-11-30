(function ($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "invert";
            }

            static displayName() {
                return "Invert";
            }

            static description() {
                return "Inverts every channel of the input value (1.0 - value), including alpha when four channels are given.";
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

            static resolveInputPorts(params) {
                const channelCount = params.channelCount;

                return new Map([
                    ["value", {
                        type: channelCount === 1 ? "float" : `vec${channelCount}`,
                        description: "Value to be inverted."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                const channelCount = params.channelCount;

                return new Map([
                    ["inverted", {
                        type: channelCount === 1 ? "float" : `vec${channelCount}`,
                        description: "Inverted value."
                    }],
                ]);
            }

            compile(context) {
                const value = context.getInput(this, "value");

                const outputType = this.outputPorts.get("inverted").type;
                const outputName = context.uniqueName(this, "inverted");

                const statements = [
                    `${outputType} ${outputName} = ${outputType}(1.0 - ${value});`,
                ];

                const outputs = new Map([
                    ["inverted", {
                        type: outputType,
                        expression: outputName,
                    }],
                ]);

                return {
                    statements: statements,
                    outputs: outputs,
                };
            }
        }
    );

})(OpenSeadragon);
