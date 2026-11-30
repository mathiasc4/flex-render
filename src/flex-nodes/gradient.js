(function ($) {

    const neighborhood3x3Names = Object.freeze([
        "top_left",
        "top",
        "top_right",
        "left",
        "center",
        "right",
        "bottom_left",
        "bottom",
        "bottom_right",
    ]);

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Node that computes Sobel X/Y gradients from a 3x3 neighborhood.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "sobel-gradient";
            }

            static displayName() {
                return "Sobel Gradient";
            }

            static description() {
                return "Computes Sobel X and Y gradients from a 3x3 neighborhood.";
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
                const type = channelCount === 1 ? "float" : `vec${channelCount}`;

                const inputPorts = new Map();

                for (const name of neighborhood3x3Names) {
                    inputPorts.set(name, {
                        type: type,
                        description: `Sample at the ${name} position.`
                    });
                }

                return inputPorts;
            }

            static resolveOutputPorts(params) {
                const channelCount = params.channelCount;
                const type = channelCount === 1 ? "float" : `vec${channelCount}`;

                return new Map([
                    ["gx", {
                        type: type,
                        description: "Sobel X gradient."
                    }],
                    ["gy", {
                        type: type,
                        description: "Sobel Y gradient."
                    }],
                ]);
            }

            compile(context) {
                const tl = context.getInput(this, "top_left");
                const t = context.getInput(this, "top");
                const tr = context.getInput(this, "top_right");
                const l = context.getInput(this, "left");
                const r = context.getInput(this, "right");
                const bl = context.getInput(this, "bottom_left");
                const b = context.getInput(this, "bottom");
                const br = context.getInput(this, "bottom_right");

                const gxType = this.outputPorts.get("gx").type;
                const gyType = this.outputPorts.get("gy").type;

                const gxName = context.uniqueName(this, "gx");
                const gyName = context.uniqueName(this, "gy");

                const statements = [
                    `${gxType} ${gxName} = - ${tl} + ${tr} - 2.0 * ${l} + 2.0 * ${r} - ${bl} + ${br};`,
                    `${gyType} ${gyName} = - ${tl} - 2.0 * ${t} - ${tr} + ${bl} + 2.0 * ${b} + ${br};`,
                ];

                const outputs = new Map([
                    ["gx", { type: gxType, expression: gxName }],
                    ["gy", { type: gyType, expression: gyName }],
                ]);

                return {
                    statements: statements,
                    outputs: outputs,
                };
            }
        }
    );


    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Module that converts vector gradients to scalar magnitude.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "gradient-magnitude";
            }

            static displayName() {
                return "Gradient Magnitude";
            }

            static description() {
                return "Computes scalar edge strength from X and Y gradients.";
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
                const type = channelCount === 1 ? "float" : `vec${channelCount}`;

                return new Map([
                    ["gx", {
                        type: type,
                        description: "X gradient value."
                    }],
                    ["gy", {
                        type: type,
                        description: "Y gradient value."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["magnitude", {
                        type: "float",
                        description: "Scalar gradient magnitude.",
                    }],
                ]);
            }

            compile(context) {
                const gx = context.getInput(this, "gx");
                const gy = context.getInput(this, "gy");

                const magnitudeName = context.uniqueName(this, "magnitude");

                const statements = [
                    `float ${magnitudeName} = length(${gx}) + length(${gy});`
                ];

                const outputs = new Map([
                    ["magnitude", {
                        type: "float",
                        expression: magnitudeName,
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
