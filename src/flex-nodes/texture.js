(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Blends a texture (via the texture atlas) into an RGBA color.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "texture";
            }

            static displayName() {
                return "Texture";
            }

            static description() {
                return "Blends a texture selected by the image control into an RGBA color, using the minimum RGB of both as the blend mask.";
            }

            static paramSchemas() {
                return new Map();
            }

            static controlDefinitions() {
                return new Map([
                    ["texture", {
                        default: { type: "image" },
                        accepts: (type) => type === "vec4",
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["value", {
                        type: "vec4",
                        description: "RGBA color to blend the texture into."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "Input color blended with the texture."
                    }],
                ]);
            }

            compile(context) {
                const value = context.getInput(this, "value");

                const textureName = context.uniqueName(this, "texture");
                const outputName = context.uniqueName(this, "color");

                const statements = [
                    `vec4 ${textureName} = ${context.getControl(this, "texture").sample("v_texture_coords * 2.0", "vec2")};`,
                    `vec4 ${outputName} = blendAlpha(${value}, ${textureName}, min(${value}.rgb, ${textureName}.rgb));`,
                ];

                return {
                    statements: statements,
                    outputs: new Map([
                        ["color", { type: "vec4", expression: outputName }],
                    ]),
                };
            }

            static inputDocs() {
                return [
                    {
                        shape: new Map([
                            ["value", {
                                description: "RGBA color to blend the texture into.",
                                types: [{ type: "vec4" }],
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
                                description: "Input color blended with the texture.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("texture", {
        nodes: {
            src: {
                type: "sample",
                params: { sourceIndex: 0, channelIndexes: [0, 1, 2, 3] },
            },
            texture: {
                type: "texture",
                inputs: { value: "src.value" },
            },
        },
        output: "texture.color",
    });

})(OpenSeadragon);
