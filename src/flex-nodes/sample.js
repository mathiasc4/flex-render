(function ($) {

    const neighborhood3x3NamesAndOffsets = Object.freeze([
        ["top_left", -1, -1],
        ["top", 0, -1],
        ["top_right", 1, -1],
        ["left", -1, 0],
        ["center", 0, 0],
        ["right", 1, 0],
        ["bottom_left", -1, 1],
        ["bottom", 0, 1],
        ["bottom_right", 1, 1]
    ]);

    const channelTypeDocs = Object.freeze([1, 2, 3, 4].map(count => Object.freeze({
        type: count === 1 ? "float" : `vec${count}`,
        conditions: Object.freeze([`channelIndexes.length === ${count}`]),
    })));

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "sample";
            }

            static displayName() {
                return "Sample";
            }

            static description() {
                return "Samples one to four numeric channels from one source slot and returns float, vec2, vec3, or vec4.";
            }

            static paramSchemas() {
                return new Map([
                    ["sourceIndex", {
                        title: "Source Index",
                        type: "integer",
                        minimum: 0,
                        default: 0,
                    }],
                    ["channelIndexes", {
                        title: "Channel Indexes",
                        type: "array",
                        itemSchema: {
                            type: "integer",
                            minimum: 0,
                            default: 0,
                        },
                        minItemCount: 1,
                        maxItemCount: 4,
                        default: [0, 1, 2, 3],
                    }],
                    ["mode", {
                        title: "Mode",
                        type: "integer",
                        minimum: 0,
                        maximum: 1,
                        default: 0,
                    }],
                ]);
            }

            static resolveSourceSlots(params) {
                const sourceIndex = params.sourceIndex;

                const sampledChannels = new Set(params.channelIndexes);

                return new Map([
                    [sourceIndex, {
                        sampledChannels: sampledChannels,
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                const channelCount = params.channelIndexes.length;
                const mode = params.mode;

                const type = channelCount === 1 ? "float" : `vec${channelCount}`;

                switch (mode) {
                    case 0: {
                        return new Map([
                            ["value", {
                                type: type,
                                description: "Value sampled from selected source channels.",
                            }],
                        ]);
                    }

                    case 1: {
                        const outputPorts = new Map();

                        for (const [name] of neighborhood3x3NamesAndOffsets) {
                            outputPorts.set(name, {
                                type: type,
                                description: `Sample at the ${name} position.`
                            });
                        }

                        return outputPorts;
                    }
                }

                return new Map();
            }

            compile(context) {
                const params = this.params;

                const sourceIndex = params.sourceIndex;
                const channelIndexes = params.channelIndexes;
                const mode = params.mode;

                const channelCount = channelIndexes.length;
                const type = channelCount === 1 ? "float" : `vec${channelCount}`;

                let statements;
                let outputs;

                switch (mode) {
                    case 0: {
                        const sampledSourceChannels = context.sampleSourceChannels(sourceIndex, channelIndexes);

                        const outputName = context.uniqueName(this, "value");

                        statements = [
                            `${type} ${outputName} = ${sampledSourceChannels};`,
                        ];

                        outputs = new Map([
                            ["value", {
                                type: type,
                                expression: outputName,
                            }],
                        ]);

                        break;
                    }

                    case 1: {
                        const sourceDimensions = context.getSourceDimensions(sourceIndex);
                        const texelSizeName = context.uniqueName(this, "texelSize");

                        statements = [
                            `vec2 ${texelSizeName} = vec2(1.0) / vec2(float(${sourceDimensions}.x), float(${sourceDimensions}.y));`,
                        ];

                        outputs = new Map();

                        for (const [name, x, y] of neighborhood3x3NamesAndOffsets) {
                            const coords = `v_texture_coords + vec2(${x}.0, ${y}.0) * ${texelSizeName}`;

                            const sampledSourceChannels = context.sampleSourceChannels(sourceIndex, channelIndexes, coords);

                            const outputName = context.uniqueName(this, name);

                            statements.push(
                                `${type} ${outputName} = ${sampledSourceChannels};`,
                            );

                            outputs.set(name, {
                                type: type,
                                expression: outputName,
                            });
                        }

                        break;
                    }
                }

                return {
                    statements: statements,
                    outputs: outputs,
                };
            }

            static outputDocs() {
                return [
                    {
                        shape: new Map([
                            ["value", {
                                description: "Value sampled from selected source channels.",
                                types: channelTypeDocs,
                            }],
                        ]),
                        conditions: [
                            "mode === 0",
                        ],
                    },
                    {
                        shape: new Map(neighborhood3x3NamesAndOffsets.map(
                            ([name]) => [name, {
                                description: `Sample at the ${name} position.`,
                                types: channelTypeDocs,
                            }]
                        )),
                        conditions: [
                            "mode === 1",
                        ],
                    },
                ];
            }
        }
    );

})(OpenSeadragon);
