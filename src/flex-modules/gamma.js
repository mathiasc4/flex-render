(function ($) {

    /**
     * Parse an integer module parameter.
     *
     * @private
     * @param {*} raw
     * @param {number} [minimum] - Optional minimum value for this parameter. Must be an integer.
     * @param {number} [maximum] - Optional maximum value for this parameter. Must be an integer.
     * @returns {number} Non-negative integer value.
     * @throws {Error} Thrown when `raw` cannot be parsed.
     */
    function parseIntegerParam(raw, minimum = undefined, maximum = undefined) {
        const value = Number.parseInt(raw, 10);

        if (!Number.isInteger(value)) {
            throw new Error(`raw must be an integer.`);
        }

        if (Number.isInteger(minimum) && value < minimum) {
            throw new Error(`raw must not be < minimum.`);
        }

        if (Number.isInteger(maximum) && value > maximum) {
            throw new Error(`raw must not be > maximum.`);
        }

        return value;
    }

    $.FlexRenderer.ShaderModuleRegistry.register(
        class HeatmapModule extends $.FlexRenderer.ShaderModule {
            static type() {
                return "gamma";
            }

            static name() {
                return "Gamma";
            }

            static description() {
                return "Applies a gamma filter to a color.";
            }

            static get paramSchemas() {
                return {
                    channelCount: {
                        title: "Channel Count",
                        type: "integer",
                        min: 1,
                        max: 4,
                        default: 1,
                    },
                };
            }

            static resolveInputPorts(params = {}) {
                return {
                    color: {
                        type: "vec4",
                        description: "RGBA color to apply a gamma filter to."
                    },
                };
            }

            static resolveOutputPorts(params = {}) {
                return {
                    adjusted: {
                        type: "vec4",
                        description: "RGBA color produced."
                    },
                };
            }

            static get defaultControls() {
                return {
                    gamma: {
                        default: {
                            type: "range_input",
                            default: 1,
                            min: 0,
                            max: 10,
                            step: 0.1,
                            title: "Gamma",
                        },
                        accepts: (type) => type === "float"
                    },
                };
            }

            compile(context) {
                const params = this.params;

                const channelCount = parseIntegerParam(params.channelCount);

                let type;

                switch (channelCount) {
                    case 1:
                        type = "float";
                        break;

                    case 2:
                        type = "vec2";
                        break;

                    case 3:
                        type = "vec3";
                        break;

                    case 4:
                        type = "vec4";
                        break;
                }

                const color = context.input("color");
                const output = context.output("inverted", type);

                const gamma = this.getControl("gamma").sample();

                const statements = `
    ${type} ${output} = pow(${color}, ${type}(1.0 / ${gamma}));
`;

                return {
                    statements: statements,
                    outputs: {
                        adjusted: {
                            type: "vec4",
                            expr: output,
                        },
                    },
                };
            }
        }
    );

})(OpenSeadragon);
