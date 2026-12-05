(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Blend node.
         *
         * The node-graph counterpart of stacking layers in a `group` with `use_mode: "blend"`.
         * Colors should be straight (non-premultiplied) RGBA.
         *
         * Chain several blend nodes to blend more than two colors.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "blend";
            }

            static displayName() {
                return "Blend";
            }

            static description() {
                return "Blends the top color with the bottom color, like stacking two layers with blending.";
            }

            static paramSchemas() {
                return new Map([
                    ["mode", {
                        title: "Blend Mode",
                        type: "string",
                        default: "source-over",
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["top", {
                        type: "vec4",
                        description: "Color on top."
                    }],
                    ["bottom", {
                        type: "vec4",
                        description: "Color on bottom."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "Blended color, straight (non-premultiplied) RGBA."
                    }],
                ]);
            }

            compile(context) {
                const top = context.uniqueName(this, "top");
                const bottom = context.uniqueName(this, "bottom");
                const color = context.uniqueName(this, "color");

                const blendFunctionName = context.uniqueName(this, "blend");

                let blendFunctionCode = context.getBlendingFunction(this.params.mode);
                if (blendFunctionCode === undefined) {
                    $.console.error("Failed to parse blending mode, using default source-over.");
                    blendFunctionCode = context.getBlendingFunction("source-over");
                }

                const definitions = [`
vec4 ${blendFunctionName}(vec4 fg, vec4 bg) {
${blendFunctionCode}
}
`];

                const statements = [`
vec4 ${top} = ${context.getInput(this, "top")};
vec4 ${bottom} = ${context.getInput(this, "bottom")};

vec4 ${color} = ${blendFunctionName}(${top}, ${bottom});
`];

                return {
                    definitions: definitions,
                    statements: statements,
                    outputs: new Map([
                        ["color", { type: "vec4", expression: color }],
                    ]),
                };
            }

            static inputDocs() {
                return [
                    {
                        shape: new Map([
                            ["top", {
                                description: "Color drawn on top.",
                                types: [{ type: "vec4" }],
                            }],
                            ["bottom", {
                                description: "Color underneath.",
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
                                description: "Composited color, straight (non-premultiplied) RGBA.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

})(OpenSeadragon);
