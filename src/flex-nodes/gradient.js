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

    const channelCountTypeDocs = Object.freeze([1, 2, 3, 4].map(count => Object.freeze({
        type: count === 1 ? "float" : `vec${count}`,
        conditions: Object.freeze([`channelCount === ${count}`]),
    })));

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

            static inputDocs() {
                return [
                    {
                        shape: new Map(neighborhood3x3Names.map(
                            name => [name, {
                                description: `Sample at the ${name} position.`,
                                types: channelCountTypeDocs,
                            }]
                        )),
                    },
                ];
            }

            static outputDocs() {
                return [
                    {
                        shape: new Map([
                            ["gx", {
                                description: "Sobel X gradient.",
                                types: channelCountTypeDocs,
                            }],
                            ["gy", {
                                description: "Sobel Y gradient.",
                                types: channelCountTypeDocs,
                            }],
                        ]),
                    },
                ];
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

            static inputDocs() {
                return [
                    {
                        shape: new Map([
                            ["gx", {
                                description: "X gradient value.",
                                types: channelCountTypeDocs,
                            }],
                            ["gy", {
                                description: "Y gradient value.",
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
                            ["magnitude", {
                                description: "Scalar gradient magnitude.",
                                types: [{ type: "float" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register(
        "sobel",
        {
            nodes: {
                src_rgb: {  // eslint-disable-line camelcase
                    type: "sample",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0, 1, 2],
                        mode: 1,
                    },
                },
                src_a: {  // eslint-disable-line camelcase
                    type: "sample",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [3],
                        mode: 0,
                    },
                },
                sobel_gradient: {  // eslint-disable-line camelcase
                    type: "sobel-gradient",
                    params: {
                        channelCount: 3,
                    },
                    inputs: {
                        top_left: "src_rgb.top_left",  // eslint-disable-line camelcase
                        top: "src_rgb.top",
                        top_right: "src_rgb.top_right",  // eslint-disable-line camelcase
                        left: "src_rgb.left",
                        center: "src_rgb.center",
                        right: "src_rgb.right",
                        bottom_left: "src_rgb.bottom_left",  // eslint-disable-line camelcase
                        bottom: "src_rgb.bottom",
                        bottom_right: "src_rgb.bottom_right",  // eslint-disable-line camelcase
                    },
                },
                gradient_magnitude: {  // eslint-disable-line camelcase
                    type: "gradient-magnitude",
                    params: {
                        channelCount: 3,
                    },
                    inputs: {
                        gx: "sobel_gradient.gx",
                        gy: "sobel_gradient.gy",
                    },
                },
                colorize: {
                    type: "colorize",
                    params: {
                        grayscale: true,
                    },
                    inputs: {
                        value: "gradient_magnitude.magnitude",
                        alpha: "src_a.value",
                    },
                }
            },
            output: "colorize.color",
        },
    );

})(OpenSeadragon);
