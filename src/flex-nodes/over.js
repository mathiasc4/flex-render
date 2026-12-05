(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Over node: alpha-composites one color over another ("source-over").
         *
         * The node-graph counterpart of stacking layers in a `group` with
         * `use_mode: "blend"` and `use_blend: "source-over"`. Colors are straight
         * (non-premultiplied) RGBA, as every color-producing node emits them.
         * Chain several over nodes to stack more than two colors.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "over";
            }

            static displayName() {
                return "Over";
            }

            static description() {
                return "Alpha-composites the top color over the bottom color (source-over), like stacking two layers with source-over blending. Both are straight (non-premultiplied) RGBA.";
            }

            static paramSchemas() {
                return new Map();
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["top", {
                        type: "vec4",
                        description: "Color drawn on top."
                    }],
                    ["bottom", {
                        type: "vec4",
                        description: "Color underneath."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "Composited color, straight (non-premultiplied) RGBA."
                    }],
                ]);
            }

            compile(context) {
                const top = context.uniqueName(this, "top");
                const bottom = context.uniqueName(this, "bottom");
                const alpha = context.uniqueName(this, "alpha");
                const color = context.uniqueName(this, "color");

                const statements = [`
vec4 ${top} = ${context.getInput(this, "top")};
vec4 ${bottom} = ${context.getInput(this, "bottom")};
float ${alpha} = ${top}.a + ${bottom}.a * (1.0 - ${top}.a);
vec4 ${color} = ${alpha} > 0.0 ?
    vec4((${top}.rgb * ${top}.a + ${bottom}.rgb * ${bottom}.a * (1.0 - ${top}.a)) / ${alpha}, ${alpha}) :
    vec4(0.0);
`];

                return {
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
