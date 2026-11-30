(function($) {

    $.FlexRenderer.ShaderNodeClassRegistry.register(
        /**
         * Global threshold with OpenCV-like threshold modes.
         */
        class extends $.FlexRenderer.ShaderNode {
            static type() {
                return "threshold";
            }

            static displayName() {
                return "Threshold";
            }

            static description() {
                return "Global threshold with five OpenCV-like modes (binary, binary inverse, truncate, to zero, to zero inverse). Binary modes can be colorized with foreground and background colors.";
            }

            static paramSchemas() {
                return new Map();
            }

            static controlDefinitions() {
                return new Map([
                    ["threshold", {
                        default: {
                            type: "range",
                            default: 0.5,
                            min: 0,
                            max: 1,
                            step: 0.005,
                            title: "Threshold"
                        },
                        accepts: (type) => type === "float"
                    }],
                    ["max_value", {
                        default: {
                            type: "range",
                            default: 1.0,
                            min: 0,
                            max: 1,
                            step: 0.005,
                            title: "Max value"
                        },
                        accepts: (type) => type === "float"
                    }],
                    ["version", {
                        default: {
                            type: "select",
                            default: 0,
                            title: "Mode",
                            options: [
                                { value: 0, label: "Binary" },
                                { value: 1, label: "Binary inv" },
                                { value: 2, label: "Trunc" },
                                { value: 3, label: "To zero" },
                                { value: 4, label: "To zero inv" }
                            ]
                        },
                        accepts: (type) => type === "int"
                    }],
                    ["colorize_binary", {
                        default: {
                            type: "bool",
                            default: true,
                            title: "Colorize binary"
                        },
                        accepts: (type) => type === "bool"
                    }],
                    ["fg_color", {
                        default: {
                            type: "color",
                            default: "#ffffff",
                            title: "Foreground"
                        },
                        accepts: (type) => type === "vec3"
                    }],
                    ["bg_color", {
                        default: {
                            type: "color",
                            default: "#000000",
                            title: "Background"
                        },
                        accepts: (type) => type === "vec3"
                    }],
                ]);
            }

            static resolveInputPorts(params) {
                return new Map([
                    ["value", {
                        type: "float",
                        description: "Scalar value to threshold."
                    }],
                ]);
            }

            static resolveOutputPorts(params) {
                return new Map([
                    ["value", {
                        type: "float",
                        description: "Thresholded scalar value."
                    }],
                    ["color", {
                        type: "vec4",
                        description: "Opaque grayscale of the thresholded value, or foreground/background colors in colorized binary modes."
                    }],
                ]);
            }

            compile(context) {
                const n = (name) => context.uniqueName(this, name);
                const control = (name) => context.getControl(this, name);

                const src = n("src");
                const thr = n("thr");
                const maxv = n("maxv");
                const mode = n("mode");
                const outv = n("outv");
                const m = n("m");
                const color = n("color");

                const statements = [`
float ${src} = ${context.getInput(this, "value")};
float ${thr} = ${control("threshold").sample()};
float ${maxv} = ${control("max_value").sample()};
int ${mode} = int(${control("version").sample()});

float ${outv};
if (${mode} == 0) {               // THRESH_BINARY
    ${outv} = ${src} > ${thr} ? ${maxv} : 0.0;
} else if (${mode} == 1) {        // THRESH_BINARY_INV
    ${outv} = ${src} > ${thr} ? 0.0 : ${maxv};
} else if (${mode} == 2) {        // THRESH_TRUNC
    ${outv} = min(${src}, ${thr});
} else if (${mode} == 3) {        // THRESH_TOZERO
    ${outv} = ${src} > ${thr} ? ${src} : 0.0;
} else {                          // THRESH_TOZERO_INV
    ${outv} = ${src} > ${thr} ? 0.0 : ${src};
}

vec4 ${color} = vec4(vec3(${outv}), 1.0);

// binary modes can be shown as fg/bg instead of grayscale
if (${control("colorize_binary").sample()} && (${mode} == 0 || ${mode} == 1)) {
    float ${m} = ${maxv} > 0.0 ? clamp(${outv} / ${maxv}, 0.0, 1.0) : 0.0;
    ${color} = vec4(mix(${control("bg_color").sample()}, ${control("fg_color").sample()}, ${m}), 1.0);
}
`];

                return {
                    statements: statements,
                    outputs: new Map([
                        ["value", { type: "float", expression: outv }],
                        ["color", { type: "vec4", expression: color }],
                    ]),
                };
            }

            static inputDocs() {
                return [
                    {
                        shape: new Map([
                            ["value", {
                                description: "Scalar value to threshold.",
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
                            ["value", {
                                description: "Thresholded scalar value.",
                                types: [{ type: "float" }],
                            }],
                            ["color", {
                                description: "Opaque grayscale of the thresholded value, or foreground/background colors in colorized binary modes.",
                                types: [{ type: "vec4" }],
                            }],
                        ]),
                    },
                ];
            }
        }
    );

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("threshold", {
        nodes: {
            src: {
                type: "sample",
                params: { sourceIndex: 0, channelIndexes: [0] },
            },
            threshold: {
                type: "threshold",
                inputs: { value: "src.value" },
            },
        },
        output: "threshold.color",
    });

})(OpenSeadragon);
