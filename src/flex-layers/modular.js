(function ($) {

    $.FlexRenderer.ShaderLayerRegistry.register(
        class ModularShaderLayer extends $.FlexRenderer.ShaderLayer {
            static type() {
                return "modular";
            }

            static name() {
                return "Modular";
            }

            static description() {
                return "Builds a ShaderLayer output from a typed DAG of ShaderNodes. vec4 and vec3 graph outputs render as colour "
                    + "(clamped to [0, 1]); bool, int, float and vec2 outputs render as debug visualisations: bool as "
                    + "black/white, int as a hashed colour, float through a blue-to-red colormap, and vec2 as a direction "
                    + "hue scaled by its magnitude.";
            }

            static supportsHighPrecision() {
                return true;
            }

            static requiresInteraction() {
                return true;
            }

            static sources() {
                return [];
            }

            // static get defaultControls() {
            //     return {
            //         opacity: false
            //     };
            // }

            construct() {
                const graphConfig = this.__shaderConfig.graph || {};
                const { result: graph, diagnostics } = $.FlexRenderer.ShaderNodeGraph.createFromConfig(graphConfig);

                /**
                 * Runtime graph, or null when the graph config is invalid.
                 *
                 * @private
                 * @type {OpenSeadragon.FlexRenderer.ShaderNodeGraph | null}
                 */
                this._graph = graph;

                if (graph === null) {
                    $.console.error(`ShaderLayer '${this.id}' (modular): the graph config is invalid; the layer renders the error color.`);
                    $.FlexRenderer.logDiagnostics(diagnostics);
                }

                super.construct();
            }

            init() {
                super.init();

                if (this._graph) {
                    this._graph.init(this);
                }
            }

            getControlDefinitions() {
                return $.extend(
                    true,
                    {},
                    this.constructor.defaultControls,
                    this._graph ? Object.fromEntries(this._graph.getControlDefinitions()) : {},
                );
            }

            getFragmentShaderDefinition() {
                if (this._graph === null) {
                    return super.getFragmentShaderDefinition();
                }

                const compiledGraph = this._graph.compile(this, this.backend);

                let graphDefinitions;

                if (compiledGraph.definitions.length > 0) {
                    graphDefinitions = [
                        `// BEGIN definitions for graph of modular shader layer ${this.id}`,
                        compiledGraph.definitions.join("\n"),
                        `// END definitions for graph of modular shader layer ${this.id}`,
                    ].join("\n");
                } else {
                    graphDefinitions = `// NO definitions for graph of modular shader layer ${this.id}`;
                }

                const graphFunction = [
                    `${compiledGraph.output.type} run_${this.uid}_graph() {`,
                    ...compiledGraph.statements.map((statement) => `    ${statement}`),
                    `    return ${compiledGraph.output.expression};`,
                    "}",
                ].join("\n");

                return [
                    super.getFragmentShaderDefinition(),
                    graphDefinitions,
                    graphFunction,
                ].join("\n\n");
            }

            getFragmentShaderExecution() {
                if (this._graph === null) {
                    return "return vec4(1.0, 0.0, 1.0, 1.0);";
                }

                const compiledGraph = this._graph.compile(this, this.backend);

                const runGraph = `run_${this.uid}_graph()`;

                switch (compiledGraph.output.type) {
                    case "bool": {
                        return [
                            `bool graphOutput = ${runGraph};`,
                            `return vec4(vec3(graphOutput ? 1.0 : 0.0), 1.0);`,
                        ].join("\n");
                    }

                    case "int": {
                        return [
                            `int graphOutput = ${runGraph};`,
                            `float _h = fract(sin(float(abs(graphOutput)) * 12.9898) * 43758.5453);`,
                            `return vec4(fract(_h + 0.00), fract(_h + 0.37), fract(_h + 0.71), 1.0);`,
                        ].join("\n");
                    }

                    case "float": {
                        return [
                            `float graphOutput = ${runGraph};`,
                            `float clampedGraphOutput = clamp(graphOutput, 0.0, 1.0);`,
                            `vec3 _c = clamp(vec3(`,
                            `    1.5 * clampedGraphOutput - 0.5,`,
                            `    1.5 - abs(2.0 * clampedGraphOutput - 1.0),`,
                            `    1.0 - 1.5 * clampedGraphOutput`,
                            `), 0.0, 1.0);`,
                            `return vec4(_c, 1.0);`
                        ].join("\n");
                    }

                    case "vec2": {
                        return [
                            `vec2 graphOutput = ${runGraph};`,
                            `float _m = clamp(length(graphOutput), 0.0, 1.0);`,
                            `float _a = atan(graphOutput.y, graphOutput.x);`,
                            `vec3 _dir = 0.5 + 0.5 * cos(_a + vec3(0.0, 2.0943951, 4.1887902));`,
                            `return vec4(_dir * max(_m, 0.15), 1.0);`,
                        ].join("\n");
                    }

                    case "vec3": {
                        return [
                            `vec3 graphOutput = ${runGraph};`,
                            "return vec4(clamp(graphOutput, 0.0, 1.0), 1.0);",
                        ].join("\n");
                    }

                    case "vec4": {
                        return [
                            `vec4 graphOutput = ${runGraph};`,
                            "return clamp(graphOutput, 0.0, 1.0);",
                        ].join("\n");
                    }

                    default:
                        return "return vec4(1.0, 0.0, 1.0, 1.0);";
                }
            }
        }
    );
})(OpenSeadragon);
