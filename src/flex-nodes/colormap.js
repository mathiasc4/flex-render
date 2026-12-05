(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Colormap node.
         *
         * Maps a scalar through a colormap control and uses an advanced slider as the
         * visibility mask. The number of color classes is always threshold.breaks.length + 1;
         * the `connect` control (default true) syncs colormap step boundaries to the break
         * positions. `connect` only has an effect when `color` is a colormap-family control.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "colormap";
            }

            static displayName() {
                return "ColorMap";
            }

            static description() {
                return "Maps a scalar value through a discrete color palette, with an advanced slider as the visibility mask. The number of color classes is always threshold.breaks.length + 1; connect syncs step boundaries to break positions.";
            }

            static paramSchemas() {
                return new Map();
            }

            static controlDefinitions() {
                return new Map([
                    ["color", {
                        default: {
                            type: "colormap",
                            steps: 3, //number of categories
                            default: "Viridis",
                            mode: "sequential",
                            title: "Colormap",
                            continuous: false,
                        },
                        accepts: (type) => type === "vec3"
                    }],
                    ["threshold", {
                        default: {
                            type: "advanced_slider",
                            // The slider reads `breaks`. A `default` here would survive a shallow
                            // merge with a node-level `breaks` and leave two disagreeing break lists.
                            breaks: [0.25, 0.75], //breaks/separators, e.g. one less than bin count
                            mask: [1, 0, 1],  //same number of steps as color
                            title: "Breaks",
                            pips: {
                                mode: "positions",
                                values: [0, 35, 50, 75, 90, 100],
                                density: 4
                            }
                        },
                        accepts: (type) => type === "float",
                        required: { type: "advanced_slider", inverted: false }
                    }],
                    ["connect", {
                        default: { type: "bool", interactive: true, title: "Connect breaks: ", default: true },
                        accepts: (type) => type === "bool"
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["value", {
                        type: "float",
                        description: "Scalar value to map through the colormap."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["color", {
                        type: "vec4",
                        description: "Colormap color; alpha is 1.0 where the threshold mask is set, 0.0 elsewhere."
                    }],
                ]);
            }

            compile(context) {
                const value = context.getInput(this, "value");
                const outputName = context.uniqueName(this, "color");

                const color = context.getControl(this, "color").sample(value, "float");
                const threshold = context.getControl(this, "threshold").sample(value, "float");

                return {
                    statements: [
                        `vec4 ${outputName} = vec4(${color}, step(0.05, ${threshold}));`,
                    ],
                    outputs: new Map([
                        ["color", { type: "vec4", expression: outputName }],
                    ]),
                };
            }

            /**
             * Keeps the colormap step count (and, with `connect`, the step boundaries) in sync
             * with the threshold breaks, at start and on every break change.
             *
             * @param {ShaderNodeInitContext} context
             */
            init(context) {
                const color = context.getControl(this, "color");
                const threshold = context.getControl(this, "threshold");
                const connect = context.getControl(this, "connect");

                // Any ColorMap-family control (including custom_colormap) exposes setSteps and
                // can therefore honour `connect`; for any other color control there is nothing to sync.
                if (!color || !threshold || typeof color.setSteps !== "function") {
                    return;
                }

                const Configurator = $.FlexRenderer.ShaderConfigurator;
                const resolveBreaks = (params) => (Configurator && typeof Configurator.resolveEffectiveBreaks === "function") ?
                    Configurator.resolveEffectiveBreaks(params) :
                    [];

                // Read breaks through the same canonical accessor the coupling validator uses,
                // so validation cannot disagree with runtime coercion. Live drag updates pass
                // their fresh values in directly via the 'breaks' callback; other call sites
                // (e.g. the connect toggle) read the slider's live state, which `params.breaks`
                // lags behind once the user has dragged.
                const breaksOf = (override) => {
                    if (Array.isArray(override)) {
                        return override.map(v => Number.parseFloat(v)).filter(v => Number.isFinite(v));
                    }
                    if (Array.isArray(threshold.raw)) {
                        const live = threshold.raw
                            .map(v => Number.parseFloat(v))
                            .filter(v => Number.isFinite(v) && v >= 0 && v <= 1);
                        if (live.length > 0) {
                            return live;
                        }
                    }
                    return resolveBreaks(threshold.params);
                };

                const warnIfMismatched = (expected) => {
                    if (this._coercionWarned || !Configurator || typeof Configurator.resolveEffectiveColorSteps !== "function") {
                        return;
                    }
                    const current = Configurator.resolveEffectiveColorSteps(color.params);
                    if (current !== expected) {
                        this._coercionWarned = true;
                        console.warn(
                            `[colormap node '${this.id}'] color step count ${current} coerced to ${expected} ` +
                            `to satisfy threshold.breaks.length + 1`
                        );
                    }
                };

                const syncColor = (liveBreaks) => {
                    const breaks = breaksOf(liveBreaks);
                    const expected = breaks.length + 1;
                    warnIfMismatched(expected);
                    if (connect && connect.raw) {
                        color.setSteps([0, ...breaks, 1]);
                    } else {
                        color.setSteps(expected);
                    }
                    if (typeof color.updateColormapUI === "function") {
                        color.updateColormapUI();
                    }
                };

                if (connect) {
                    connect.on("default", function() {
                        syncColor();
                    }, true);
                }

                threshold.on("breaks", function(_rawValue, encodedValue) {
                    syncColor(encodedValue);
                }, true);

                syncColor();
            }

            static inputDocs() {
                return [
                    {
                        shape: new Map([
                            ["value", {
                                description: "Scalar value to map through the colormap.",
                                types: [{ type: "float" }],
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
                                description: "Colormap color; alpha is 1.0 where the threshold mask is set, 0.0 elsewhere.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("colormap", {
        nodes: {
            src: {
                type: "sample",
                params: { sourceIndex: 0, channelIndexes: [0] },
            },
            colormap: {
                type: "colormap",
                inputs: { value: "src.value" },
                // Four classes, as in the gallery's grade map: three breaks, four palette steps,
                // every class visible. color.steps must equal threshold.breaks.length + 1.
                controls: {
                    color: { type: "colormap", default: "Spectral", steps: 4, mode: "diverging", continuous: false },
                    threshold: { type: "advanced_slider", breaks: [0.25, 0.5, 0.75], mask: [1, 1, 1, 1] },
                    connect: true,
                },
            },
        },
        output: "colormap.color",
    });

})(OpenSeadragon);
