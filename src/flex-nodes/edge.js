(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Threshold edge node with derivative-aware smoothing.
         *
         * Samples its source itself: the neighbor offset depends on zoom and on a runtime
         * control, so the neighborhood cannot be fed through fixed input ports.
         *
         * Operates only through the public sample(...) contract of the threshold control.
         * A plain range behaves like a single threshold, while advanced controls can provide
         * more complex sampled behavior without this node caring about their internals.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "edge";
            }

            static displayName() {
                return "Edge";
            }

            static description() {
                return "Samples one scalar channel and highlights threshold-boundary crossings over a local neighborhood, with separate colors for the lower and higher side of the boundary.";
            }

            static paramSchemas() {
                return new Map([
                    ["sourceIndex", {
                        title: "Source Index",
                        type: "integer",
                        minimum: 0,
                        default: 0,
                    }],
                    ["channelIndex", {
                        title: "Channel Index",
                        type: "integer",
                        minimum: 0,
                        default: 0,
                    }],
                ]);
            }

            static controlDefinitions() {
                return new Map([
                    ["threshold", {
                        default: { type: "range_input", default: 50, min: 1, max: 100, step: 1, title: "Threshold: " },
                        accepts: (type) => type === "float",
                    }],
                    ["outer_color", {
                        default: { type: "color", default: "#fff700", title: "Outer color: " },
                        accepts: (type) => type === "vec3"
                    }],
                    ["inner_color", {
                        default: { type: "color", default: "#b2a800", title: "Inner color: " },
                        accepts: (type) => type === "vec3"
                    }],
                    ["edgeThickness", {
                        default: { type: "range", default: 1, min: 0.5, max: 3, step: 0.1, title: "Edge thickness: " },
                        accepts: (type) => type === "float"
                    }],
                ]);
            }

            static resolveSourceSlots(params) {
                return new Map([
                    [params.sourceIndex, {
                        sampledChannels: new Set([params.channelIndex]),
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "Outer or inner edge color with alpha = edge strength; transparent away from threshold boundaries."
                    }],
                ]);
            }

            compile(context) {
                const n = (name) => context.uniqueName(this, name);
                const control = (name) => context.getControl(this, name);

                const sourceIndex = this.params.sourceIndex;
                const channelIndex = this.params.channelIndex;
                const sampleAt = (uvExpr) => context.sampleSourceChannel(sourceIndex, channelIndex, uvExpr);
                const threshold = (valueExpr) => control("threshold").sample(valueExpr, "float");

                const fnSoftness = n("softness");
                const fnCrossing = n("crossing");

                const definitions = [`
float ${fnSoftness}(float centerScore, float neighborhoodMin, float neighborhoodMax) {
    float localSpan = max(neighborhoodMax - neighborhoodMin, 0.0);
    float derivSpan = abs(dFdx(centerScore)) + abs(dFdy(centerScore));
    return max(0.01, max(localSpan * 0.35, derivSpan * 2.0));
}
`, `
float ${fnCrossing}(float neighborhoodMin, float neighborhoodMax, float softness) {
    float low = smoothstep(-softness, 0.0, neighborhoodMax);
    float high = 1.0 - smoothstep(0.0, softness, neighborhoodMin);
    return clamp(low * high, 0.0, 1.0);
}
`];

                const mid = n("mid");
                const dist = n("dist");
                const midScore = n("mid_score");
                const color = n("color");

                // Neighbors: [name, dx sign, dy sign] around v_texture_coords.
                const neighbors = [
                    ["u", -1, 0],
                    ["b", 1, 0],
                    ["l", 0, -1],
                    ["r", 0, 1],
                    ["ul", -1, -1],
                    ["ur", -1, 1],
                    ["bl", 1, -1],
                    ["br", 1, 1],
                ].map(([name, sx, sy]) => {
                    const offset = (sign) => (sign === 0 ? "" : ` ${sign < 0 ? "-" : "+"} ${dist}`);
                    return {
                        value: n(name),
                        score: n(`${name}_score`),
                        coords: `vec2(v_texture_coords.x${offset(sx)}, v_texture_coords.y${offset(sy)})`,
                    };
                });

                const minOf = (names) => names.reduce((acc, name) => (acc ? `min(${acc}, ${name})` : name), "");
                const maxOf = (names) => names.reduce((acc, name) => (acc ? `max(${acc}, ${name})` : name), "");
                const scores = [midScore, ...neighbors.map(nb => nb.score)];

                const neighborhoodMin = n("neighborhood_min");
                const neighborhoodMax = n("neighborhood_max");
                const softness = n("softness_value");
                const crossing = n("crossing_value");
                const outerAlpha = n("outer_alpha");
                const innerAlpha = n("inner_alpha");
                const edgeAlpha = n("edge_alpha");

                // The derivative in the softness helper is evaluated before any branching.
                const statements = [`
vec4 ${color} = vec4(0.0);

float ${mid} = ${sampleAt("v_texture_coords")};
float ${dist} = ${control("edgeThickness").sample(mid, "float")} * sqrt(zoom) * 0.005 + 0.008;
float ${midScore} = ${mid} - (${threshold(mid)});

${neighbors.map(nb => `float ${nb.value} = ${sampleAt(nb.coords)};`).join("\n")}

${neighbors.map(nb => `float ${nb.score} = ${nb.value} - (${threshold(nb.value)});`).join("\n")}

float ${neighborhoodMin} = ${minOf(scores)};
float ${neighborhoodMax} = ${maxOf(scores)};
float ${softness} = ${fnSoftness}(${midScore}, ${neighborhoodMin}, ${neighborhoodMax});
float ${crossing} = ${fnCrossing}(${neighborhoodMin}, ${neighborhoodMax}, ${softness});
float ${outerAlpha} = ${midScore} < 0.0 ? ${crossing} : 0.0;
float ${innerAlpha} = ${midScore} >= 0.0 ? ${crossing} : 0.0;
float ${edgeAlpha} = max(${outerAlpha}, ${innerAlpha});

if (${mid} >= 1e-6 && ${edgeAlpha} > 0.01) {
    ${color} = vec4(${outerAlpha} >= ${innerAlpha} ? ${control("outer_color").sample()} : ${control("inner_color").sample()}, ${edgeAlpha});
}
`];

                return {
                    definitions: definitions,
                    statements: statements,
                    outputs: new Map([
                        ["color", { type: "vec4", expression: color }],
                    ]),
                };
            }

            static outputDocs() {
                return [
                    {
                        shape: new Map([
                            ["color", {
                                description: "Outer or inner edge color with alpha = edge strength; transparent away from threshold boundaries.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("edge", {
        nodes: {
            edge: {
                type: "edge",
                params: { sourceIndex: 0, channelIndex: 0 },
            },
        },
        output: "edge.color",
    });

})(OpenSeadragon);
