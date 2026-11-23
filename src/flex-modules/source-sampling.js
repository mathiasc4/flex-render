(function($) {
    /**
     * Read a non-negative integer module parameter.
     *
     * @private
     * @param {*} raw
     * @param {number} defaultValue - Default value used when the parameter is absent.
     * @returns {number} Non-negative integer value.
     * @throws {Error} Thrown when `raw` cannot be parsed.
     */
    function parseNonNegativeIntegerParam(raw, defaultValue) {
        if (raw === undefined || raw === null) {
            return defaultValue;
        }

        const value = Number.parseInt(raw, 10);

        if (!Number.isInteger(value) || value < 0 || String(value) !== String(raw).trim()) {
            throw new Error(`raw must be a non-negative integer.`);
        }

        return value;

        //     const raw = module.params[name];
        //
        //     if (raw === undefined || raw === null) { // eslint-disable-line eqeqeq
        //         return {
        //             ok: true,
        //             value: defaultValue
        //         };
        //     }
        //
        //     const value = Number.parseInt(raw, 10);
        //     if (!Number.isInteger(value) || value < 0 || String(value) !== String(raw).trim()) {
        //         context.error({
        //             code: "invalid-integer-param",
        //             message: `${module.constructor.name}: params.${name} must be a non-negative integer.`,
        //             path: context.paramPath(name),
        //             details: {
        //                 paramName: name,
        //                 value: raw
        //             }
        //         });
        //
        //         return {
        //             ok: false,
        //             value: defaultValue
        //         };
        //     }
        //
        //     return {
        //         ok: true,
        //         value
        //     };
    }

    /**
     * Parse a one-to-four-element numeric channel index array.
     *
     * @private
     * @param {*} raw - Value to parse.
     * @returns {Array<number>} Array of channel indexes.
     * @throws {Error} Thrown when `raw` cannot be parsed.
     */
    function parseChannelIndexesParam(raw) {
        if (!Array.isArray(raw) || raw.length < 1 || raw.length > 4) {
            throw new Error(`raw must be an array with one to four non-negative integers.`);
        }

        return raw.map((value, index) => {
            if (!Number.isInteger(value) || value < 0) {
                throw new Error(`raw[${index}] must be a non-negative integer.`);
            }

            return value;
        });

        // const raw = module.params.channelIndexes;
        //
        //     if (!Array.isArray(raw) || raw.length < 1 || raw.length > 4) {
        //         context.error({
        //             code: "invalid-channel-indexes-param",
        //             message: `${module.constructor.name}: params.channelIndexes must be an array with one to four non-negative integers.`,
        //             path: context.paramPath("channelIndexes"),
        //             details: {
        //                 value: raw
        //             }
        //         });
        //
        //         return {
        //             ok: false,
        //             value: [0]
        //         };
        //     }
        //
        //     const values = [];
        //     let ok = true;
        //
        //     raw.forEach((entry, index) => {
        //         const value = Number.parseInt(entry, 10);
        //         if (!Number.isInteger(value) || value < 0 || String(value) !== String(entry).trim()) {
        //             ok = false;
        //
        //             context.error({
        //                 code: "invalid-channel-index-param",
        //                 message: `${module.constructor.name}: params.channelIndexes[${index}] must be a non-negative integer.`,
        //                 path: context.paramPath("channelIndexes", index),
        //                 details: {
        //                     index,
        //                     value: entry
        //                 }
        //             });
        //
        //             return;
        //         }
        //
        //         values.push(value);
        //     });
        //
        //     return {
        //         ok,
        //         value: values.length ? values : [0]
        //     };
    }

    /**
     * Return sorted unique channel indexes.
     *
     * @private
     * @param {number[]} channelIndexes - Channel indexes to normalize.
     * @returns {number[]} Sorted unique channel indexes.
     */
    function uniqueSortedChannelIndexes(channelIndexes) {
        return Array.from(new Set(channelIndexes)).sort((a, b) => a - b);
    }

    /**
     * Return the minimum source channel count needed to sample the given channels.
     *
     * Channel indexes are zero-based, so channel 7 requires at least 8 channels.
     *
     * @private
     * @param {number[]} channelIndexes - Channel indexes read by a module.
     * @returns {number} Minimal channel count.
     */
    function getMinimalChannelCount(channelIndexes) {
        return channelIndexes.length ? Math.max(...channelIndexes) + 1 : 0;
    }

    $.FlexRenderer.ShaderModuleRegistry.register(
        /**
         * Source module that samples one to four numeric channels from one source slot.
         */
        class SampleSourceChannelsModule extends $.FlexRenderer.ShaderModule {
            static type() {
                return "sample-source-channels";
            }

            static name() {
                return "Sample Source Channels";
            }

            static description() {
                return "Samples one to four numeric channels from one source slot and returns float, vec2, vec3, or vec4.";
            }

            static paramSchemas() {
                return {
                    sourceIndex: {
                        title: "Source Index",
                        type: "integer",
                        minimum: 0,
                        default: 0,
                    },
                    channelIndexes: {
                        title: "Channel Indexes",
                        description: "Zero-based logical source channels sampled by this module.",
                        type: "array",
                        items: {
                            type: "integer",
                            minimum: 0,
                            default: 0,
                        },
                        minItems: 1,
                        maxItems: 4,
                        default: [0],
                    },
                };
            }

            static resolveOutputPorts(params = {}) {
                const count = parseChannelIndexesParam(params.channelIndexes).length;

                return {
                    value: {
                        type: count === 1 ? "float" : `vec${count}`,
                        description: "Sampled source value assembled from the configured channel indexes."
                    }
                };
            }

            static resolveSourceRequirements(params = {}) {
                const sourceIndex = parseNonNegativeIntegerParam(params.sourceIndex, 0);
                const sampledChannels = uniqueSortedChannelIndexes(parseChannelIndexesParam(params.channelIndexes));
                const minimalChannelCount = getMinimalChannelCount(sampledChannels);

                return [{
                    index: sourceIndex,
                    sampledChannels,
                    requiredChannelCount: minimalChannelCount,
                    acceptsChannelCount: (x) => x >= minimalChannelCount,
                    description: `Source ${sourceIndex} sampled channels ${sampledChannels.join(", ")}. Requires at least ${minimalChannelCount} channels.`
                }];
            }

            compile(context) {
                const params = this.params;

                const sourceIndex = parseNonNegativeIntegerParam(params.sourceIndex, 0);
                const channelIndexes = parseChannelIndexesParam(params.channelIndexes);

                const outputType = this.getOutputPorts().value.type;
                const value = context.output("value", outputType);

                const statements = `${outputType} ${value} = ${context.sampleSourceChannels(sourceIndex, channelIndexes)};`;

                return {
                    statements: statements,
                    outputs: {
                        value: {
                            type: outputType,
                            expr: value
                        }
                    }
                };
            }
        }
    );
})(OpenSeadragon);
