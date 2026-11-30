(function($) {
/**
 * H&E (and related) stain-separation node.
 *
 * Implements Ruifrok–Johnston color deconvolution for brightfield slides.
 * Each preset bakes a 3x3 stain matrix M whose rows are the normalized RGB
 * optical-density signatures of the stains. The inverse Q = M^-1 is computed
 * once at module load and injected as a GLSL constant; per pixel:
 *
 *   OD     = -log10((rgb*255 + 1) / 256)
 *   stains = OD * Q     (vec3 * mat3 -> row-vector multiply)
 *
 * The user picks one stain to display. Outputs are the stain concentration and a
 * color rendered in the chosen style (natural reconstruction, tinted, grayscale).
 */

// Standard Ruifrok stain RGB-OD vectors.
const STAIN_VECTORS = {
    H: [0.65, 0.70, 0.29],
    E: [0.07, 0.99, 0.11],
    DAB: [0.27, 0.57, 0.78],
    MG: [0.0, 1.0, 0.0],
    R: [0.27, 0.57, 0.78]   // Ruifrok's residual for HE
};

// Stain enum -> select option index. Must match the `stain` control options below.
const STAIN_H = 0;
const STAIN_E = 1;
const STAIN_DAB = 2;
const STAIN_MG = 3;
const STAIN_R = 4;

function normalize3(v) {
    const m = Math.hypot(v[0], v[1], v[2]);
    return m > 0 ? [v[0] / m, v[1] / m, v[2] / m] : [0, 0, 0];
}

function cross3(a, b) {
    return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0]
    ];
}

// Build a 3-row stain matrix; if autoResidualIndex is given, fill that row
// with the cross product of the other two normalized rows.
function buildMatrix(rows, autoResidualIndex) {
    const m = rows.map(r => r ? normalize3(r) : null);
    if (autoResidualIndex !== undefined) {
        const others = m.filter((_, i) => i !== autoResidualIndex);
        m[autoResidualIndex] = normalize3(cross3(others[0], others[1]));
    }
    return m;
}

function inverse3(rows) {
    const [a, b, c] = rows[0];
    const [d, e, f] = rows[1];
    const [g, h, i] = rows[2];
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (Math.abs(det) < 1e-12) {
        return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    }
    const k = 1 / det;
    return [
        [(e * i - f * h) * k, (c * h - b * i) * k, (b * f - c * e) * k],
        [(f * g - d * i) * k, (a * i - c * g) * k, (c * d - a * f) * k],
        [(d * h - e * g) * k, (b * g - a * h) * k, (a * e - b * d) * k]
    ];
}

// Emit a GLSL mat3 literal in column-major order from a row-major JS matrix.
// We use vec3 * mat3 in GLSL, which is row-vector * matrix; storing M^-1 in
// the natural column-major layout makes that multiply produce the right thing.
function glslMat3(rowMajor) {
    const f = (x) => Number(x).toFixed(6);
    const m = rowMajor;
    return `mat3(` +
        `${f(m[0][0])}, ${f(m[1][0])}, ${f(m[2][0])}, ` +
        `${f(m[0][1])}, ${f(m[1][1])}, ${f(m[2][1])}, ` +
        `${f(m[0][2])}, ${f(m[1][2])}, ${f(m[2][2])})`;
}

function glslVec3(v) {
    const f = (x) => Number(x).toFixed(6);
    return `vec3(${f(v[0])}, ${f(v[1])}, ${f(v[2])})`;
}

// preset id -> { GLSL inverse literal, per-row stain vectors, mapping
// from stain enum to row index, list of stains the preset exposes }.
// Row order in each `rows` array fixes the index of each stain in `stains`
// that comes out of the deconvolution.
const PRESETS = (() => {
    function build(id, rowsInput, stainOrder, autoResidualIndex) {
        const rows = buildMatrix(rowsInput, autoResidualIndex);
        const inv = inverse3(rows);
        // stainEnum -> row index (0..2), or -1 if not in this preset.
        const stainToRow = { H: -1, E: -1, DAB: -1, MG: -1, R: -1 };
        stainOrder.forEach((name, idx) => {
            stainToRow[name] = idx;
        });
        return {
            id,
            matrixInvGlsl: glslMat3(inv),
            // Per-row normalized stain RGB-OD vector, used for natural reconstruction.
            stainVecGlsl: rows.map(glslVec3),
            stainToRow,
            stainOrder
        };
    }

    return {
        he: build("he", [STAIN_VECTORS.H, STAIN_VECTORS.E, STAIN_VECTORS.R], ["H", "E", "R"]),
        hdab: build("hdab", [STAIN_VECTORS.H, STAIN_VECTORS.DAB, null], ["H", "DAB", "R"], 2),
        hedab: build("hedab", [STAIN_VECTORS.H, STAIN_VECTORS.E, STAIN_VECTORS.DAB], ["H", "E", "DAB"]),
        mgdab: build("mgdab", [STAIN_VECTORS.MG, STAIN_VECTORS.DAB, null], ["MG", "DAB", "R"], 2)
    };
})();

const PRESET_INDEX = ["he", "hdab", "hedab", "mgdab"];

/**
 * GLSL helpers mapping (preset, stain) -> matrix row index, plus per-preset M^-1 and
 * stain vectors. Indices are stable across the `preset` and `stain` control values.
 *
 * @param {{matrixInv: string, row: string, vector: string, pick: string}} fn - Unique function names.
 * @returns {Array<string>} GLSL definitions.
 */
function buildHelpersGlsl(fn) {
    const matrixBranches = PRESET_INDEX
        .map((id, i) => `    if (preset == ${i}) return ${PRESETS[id].matrixInvGlsl};`)
        .join("\n");

    const rowBranches = PRESET_INDEX.map((id, presetIdx) => {
        const m = PRESETS[id].stainToRow;
        const checks = [
            ["H", STAIN_H],
            ["E", STAIN_E],
            ["DAB", STAIN_DAB],
            ["MG", STAIN_MG],
            ["R", STAIN_R]
        ]
            .filter(([key]) => m[key] >= 0)
            .map(([key, enumVal]) => `        if (stain == ${enumVal}) return ${m[key]};`)
            .join("\n");
        return `    if (preset == ${presetIdx}) {\n${checks}\n        return -1;\n    }`;
    }).join("\n");

    const vectorBranches = PRESET_INDEX.map((id, presetIdx) => {
        const vecs = PRESETS[id].stainVecGlsl;
        const checks = vecs.map((v, row) => `        if (row == ${row}) return ${v};`).join("\n");
        return `    if (preset == ${presetIdx}) {\n${checks}\n    }`;
    }).join("\n");

    return [`
mat3 ${fn.matrixInv}(int preset) {
${matrixBranches}
    return mat3(1.0);
}
`, `
int ${fn.row}(int preset, int stain) {
${rowBranches}
    return -1;
}
`, `
vec3 ${fn.vector}(int preset, int row) {
${vectorBranches}
    return vec3(0.0);
}
`, `
float ${fn.pick}(vec3 stains, int row) {
    if (row == 0) return stains.x;
    if (row == 1) return stains.y;
    return stains.z;
}
`];
}

$.FlexRenderer.ShaderNodeClassRegistry.register(
    class extends $.FlexRenderer.ShaderNode {
        static type() {
            return "stain-separation";
        }

        static displayName() {
            return "Stain Separation";
        }

        static description() {
            return "Ruifrok–Johnston color deconvolution for brightfield H&E and related stain combinations (H-DAB, HE-DAB, MG-DAB). Outputs the concentration of one selected stain and a color rendered in the chosen style.";
        }

        static paramSchemas() {
            return new Map();
        }

        static controlDefinitions() {
            return new Map([
                ["preset", {
                    default: {
                        type: "select",
                        default: 0,
                        title: "Preset",
                        options: [
                            { value: 0, label: "H&E" },
                            { value: 1, label: "H-DAB" },
                            { value: 2, label: "HE-DAB" },
                            { value: 3, label: "MG-DAB" }
                        ]
                    },
                    accepts: (type) => type === "int"
                }],
                ["stain", {
                    default: {
                        type: "select",
                        default: 0,
                        title: "Stain",
                        options: [
                            { value: STAIN_H, label: "Hematoxylin" },
                            { value: STAIN_E, label: "Eosin" },
                            { value: STAIN_DAB, label: "DAB" },
                            { value: STAIN_MG, label: "Methyl Green" },
                            { value: STAIN_R, label: "Residual" }
                        ]
                    },
                    accepts: (type) => type === "int"
                }],
                ["style", {
                    default: {
                        type: "select",
                        default: 0,
                        title: "Style",
                        options: [
                            { value: 0, label: "Natural" },
                            { value: 1, label: "Tinted" },
                            { value: 2, label: "Grayscale" }
                        ]
                    },
                    accepts: (type) => type === "int"
                }],
                ["tintColor", {
                    default: { type: "color", default: "#5b3ea4", title: "Tint" },
                    accepts: (type) => type === "vec3"
                }],
                ["intensity", {
                    default: { type: "range_input", default: 1.0, min: 0, max: 10, step: 0.1, title: "Intensity" },
                    accepts: (type) => type === "float"
                }],
            ]);
        }

        static resolveInputPorts(params) {
            return new Map([
                ["rgb", {
                    type: "vec3",
                    description: "RGB brightfield color in [0, 1]."
                }],
            ]);
        }

        static resolveOutputPorts(params) {
            return new Map([
                ["concentration", {
                    type: "float",
                    description: "Non-negative concentration of the selected stain, scaled by intensity; 0 when the stain is not part of the preset."
                }],
                ["color", {
                    type: "vec4",
                    description: "Selected stain rendered in the chosen style; transparent when the stain is not part of the preset."
                }],
            ]);
        }

        compile(context) {
            const n = (name) => context.uniqueName(this, name);
            const control = (name) => context.getControl(this, name);

            const fn = {
                matrixInv: n("stain_matrix_inv"),
                row: n("stain_row"),
                vector: n("stain_vector"),
                pick: n("stain_pick"),
            };

            const rgb = n("rgb");
            const od = n("od");
            const preset = n("preset");
            const stain = n("stain");
            const row = n("row");
            const stains = n("stains");
            const concentration = n("concentration");
            const style = n("style");
            const stainVec = n("stain_vec");
            const t = n("t");
            const color = n("color");

            const statements = [`
vec3 ${rgb} = clamp(${context.getInput(this, "rgb")}, vec3(1.0 / 255.0), vec3(1.0));
vec3 ${od} = -log((${rgb} * 255.0 + 1.0) / 256.0) / log(10.0);

int ${preset} = int(${control("preset").sample()});
int ${stain} = int(${control("stain").sample()});
int ${row} = ${fn.row}(${preset}, ${stain});

float ${concentration} = 0.0;
vec4 ${color} = vec4(0.0);

if (${row} >= 0) {
    vec3 ${stains} = ${od} * ${fn.matrixInv}(${preset});
    ${concentration} = max(${fn.pick}(${stains}, ${row}), 0.0) * ${control("intensity").sample()};

    int ${style} = int(${control("style").sample()});
    if (${style} == 0) {
        // Natural reconstruction: rebuild what the slide would look like with only this
        // stain present. exp(-c*s*ln10) inverts the OD formulation back to RGB in [0,1].
        vec3 ${stainVec} = ${fn.vector}(${preset}, ${row});
        ${color} = vec4(clamp(exp(-${concentration} * ${stainVec} * log(10.0)), 0.0, 1.0), 1.0);
    } else {
        float ${t} = clamp(${concentration}, 0.0, 1.0);
        ${color} = ${style} == 2 ?
            vec4(vec3(${t}), ${t}) :
            vec4(${t} * ${control("tintColor").sample()}, ${t});
    }
}
`];

            return {
                definitions: buildHelpersGlsl(fn),
                statements: statements,
                outputs: new Map([
                    ["concentration", { type: "float", expression: concentration }],
                    ["color", { type: "vec4", expression: color }],
                ]),
            };
        }

        static inputDocs() {
            return [
                {
                    shape: new Map([
                        ["rgb", {
                            description: "RGB brightfield color in [0, 1].",
                            types: [{ type: "vec3" }],
                        }],
                    ]),
                },
            ];
        }

        static outputDocs() {
            return [
                {
                    shape: new Map([
                        ["concentration", {
                            description: "Non-negative concentration of the selected stain, scaled by intensity; 0 when the stain is not part of the preset.",
                            types: [{ type: "float" }],
                        }],
                        ["color", {
                            description: "Selected stain rendered in the chosen style; transparent when the stain is not part of the preset.",
                            types: [{ type: "vec4" }],
                        }],
                    ]),
                },
            ];
        }
    }
);

$.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("stain-separation", {
    nodes: {
        src: {
            type: "sample",
            params: { sourceIndex: 0, channelIndexes: [0, 1, 2] },
        },
        stains: {
            type: "stain-separation",
            inputs: { rgb: "src.value" },
        },
    },
    output: "stains.color",
});

})(OpenSeadragon);
