(function($) {
/**
 * Class-icon node.
 *
 * A scalar channel is classified by the advanced slider control; each interval is mapped to
 * its own icon, repeated over the visible class area on a configurable screen-space grid.
 *
 * Samples its source itself: each marker cell is classified by the value at the cell
 * center, which a fixed input port cannot provide.
 *
 * Node control definitions are static, so the icon controls are a fixed set
 * (`icon0` ... `icon7`); only the first `classCount` = breaks + 1 are used, at most
 * MAX_CLASSES. Changing the number of breaks triggers a rebuild (see `init`).
 */

const MAX_CLASSES = 8;

const DEFAULT_ICONS = ["diamond", "circle", "triangle-up", "square", "star", "flag", "plus", "check"];

const DEFAULT_BREAKS = [0.25, 0.75];

const toFloat = (n) => $.FlexRenderer.ShaderLayer.toShaderFloatString(n, 0, 5);

function clampClassCount(count) {
    return Math.min(MAX_CLASSES, Math.max(1, count));
}

$.FlexRenderer.ShaderNodeClassRegistry.register(
    class extends $.FlexRenderer.ShaderNode {
        static type() {
            return "iconmap";
        }

        static displayName() {
            return "IconMap";
        }

        static description() {
            return `Samples one scalar channel, classifies each screen-space marker cell by the value at its center using an advanced slider, and renders that class's icon. Supports up to ${MAX_CLASSES} classes (breaks + 1).`;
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
            const iconControls = DEFAULT_ICONS.slice(0, MAX_CLASSES).map((iconName, index) => [`icon${index}`, {
                default: {
                    type: "icon",
                    title: `Icon ${index + 1}`,
                    default: iconName,
                    size: 384,
                    padding: 10,
                    previewSize: 27
                },
                accepts: (type) => type === "vec4"
            }]);

            return new Map([
                ["threshold", {
                    default: {
                        type: "advanced_slider",
                        breaks: DEFAULT_BREAKS,   // the slider reads `breaks`, not `default`
                        mask: [1, 1, 1],
                        // maskOnly=false: the slider returns the positional ratio of the interval
                        // the value fell into (i / breakCount), with mask[] left alone as the
                        // visibility toggle. The integer interval index is recovered from it.
                        maskOnly: false,
                        title: "Breaks",
                        pips: {
                            mode: "positions",
                            values: [0, 25, 50, 75, 100],
                            density: 4
                        }
                    },
                    accepts: (type) => type === "float",
                    required: { type: "advanced_slider", inverted: false }
                }],
                ...iconControls,
                ["grid_layout", {
                    default: {
                        type: "select",
                        title: "Grid Layout",
                        default: 0,
                        options: [
                            { value: 0, label: "Square" },
                            { value: 1, label: "Brick" },
                            { value: 2, label: "Hex" }
                        ]
                    },
                    accepts: (type) => type === "int"
                }],
                ["cell_size", {
                    default: {
                        type: "range_input",
                        title: "Cell Size (px)",
                        default: 15,
                        min: 3,
                        max: 50,
                        step: 1
                    },
                    accepts: (type) => type === "float"
                }],
                ["jitter", {
                    default: {
                        type: "range_input",
                        title: "Jitter",
                        default: 0,
                        min: 0,
                        max: 0.45,
                        step: 0.01
                    },
                    accepts: (type) => type === "float"
                }],
                ["icon_scale", {
                    default: {
                        type: "range_input",
                        title: "Icon Size",
                        default: 0.82,
                        min: 0.3,
                        max: 1.0,
                        step: 0.01
                    },
                    accepts: (type) => type === "float"
                }],
                ["clip_icons", {
                    default: {
                        type: "bool",
                        title: "Clip To Data",
                        default: false
                    },
                    accepts: (type) => type === "bool"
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
                    description: "Icon of the class at the marker cell center; transparent where the class is masked or between icons."
                }],
            ]);
        }

        /**
         * Number of classes the threshold control currently defines, clamped to [1, MAX_CLASSES].
         *
         * @private
         * @param {*} threshold - Advanced slider control instance.
         * @returns {number}
         */
        _getClassCount(threshold) {
            if (threshold && Array.isArray(threshold.encodedValues) && typeof threshold.getIntervalCount === "function") {
                return clampClassCount(threshold.getIntervalCount());
            }

            const params = (threshold && threshold.params) || {};

            if (Array.isArray(params.breaks)) {
                return clampClassCount(params.breaks.length + 1);
            }

            if (Array.isArray(params.default)) {
                return clampClassCount(params.default.length + 1);
            }

            return clampClassCount(DEFAULT_BREAKS.length + 1);
        }

        compile(context) {
            const n = (name) => context.uniqueName(this, name);
            const control = (name) => context.getControl(this, name);

            const sourceIndex = this.params.sourceIndex;
            const channelIndex = this.params.channelIndex;
            const sampleAt = (uvExpr) => context.sampleSourceChannel(sourceIndex, channelIndex, uvExpr);

            const threshold = control("threshold");
            const cellSize = control("cell_size");

            const classCount = this._getClassCount(threshold);
            // Remembered so init() can tell a class-count change (rebuild) from a break move (redraw).
            this._compiledClassCount = classCount;

            const fn = {
                decodeCellSize: n("decode_cell_size"),
                hash: n("hash"),
                hash2: n("hash2"),
                jitterOffset: n("jitter_offset"),
                squarePlacement: n("square_placement"),
                hexPlacement: n("hex_placement"),
                gridPlacement: n("grid_placement"),
                gridUv: n("grid_uv"),
                cellCenterUv: n("cell_center_uv"),
                sampleIcon: n("sample_icon"),
            };

            const definitions = [`
float ${fn.decodeCellSize}(float rawValue) {
    return rawValue <= 1.0 ? mix(${toFloat(cellSize.params.min)}, ${toFloat(cellSize.params.max)}, clamp(rawValue, 0.0, 1.0)) : rawValue;
}
`, `
float ${fn.hash}(vec2 value) {
    return fract(sin(dot(value, vec2(127.1, 311.7))) * 43758.5453123);
}
`, `
vec2 ${fn.hash2}(vec2 value) {
    return vec2(
        ${fn.hash}(value),
        ${fn.hash}(value + vec2(19.19, 73.73))
    );
}
`, `
vec2 ${fn.jitterOffset}(vec2 cellId, vec2 spacing, float amount) {
    if (amount <= 0.0) {
        return vec2(0.0);
    }
    vec2 rnd = ${fn.hash2}(cellId) * 2.0 - 1.0;
    return rnd * amount * spacing;
}
`, `
vec3 ${fn.squarePlacement}(vec2 fragCoord, float cellSize, float jitterAmount, bool brickLayout) {
    float row = floor(fragCoord.y / cellSize);
    float shift = brickLayout ? 0.5 * cellSize * mod(row, 2.0) : 0.0;
    float col = floor((fragCoord.x + shift) / cellSize);
    vec2 centerPx = vec2((col + 0.5) * cellSize - shift, (row + 0.5) * cellSize);
    centerPx += ${fn.jitterOffset}(vec2(col, row), vec2(cellSize), jitterAmount);
    return vec3(centerPx, cellSize);
}
`, `
vec3 ${fn.hexPlacement}(vec2 fragCoord, float cellSize, float jitterAmount) {
    float rowHeight = cellSize * 0.8660254037844386;
    float baseRow = floor(fragCoord.y / rowHeight);
    vec2 bestCenter = fragCoord;
    float bestDist2 = 1e30;

    for (int rowOffset = -1; rowOffset <= 1; rowOffset++) {
        float row = baseRow + float(rowOffset);
        float shift = 0.5 * cellSize * mod(row, 2.0);
        float colBase = floor((fragCoord.x + shift) / cellSize);

        for (int colOffset = -1; colOffset <= 1; colOffset++) {
            float col = colBase + float(colOffset);
            vec2 centerPx = vec2((col + 0.5) * cellSize - shift, (row + 0.5) * rowHeight);
            centerPx += ${fn.jitterOffset}(vec2(col, row), vec2(cellSize, rowHeight), jitterAmount);
            vec2 delta = fragCoord - centerPx;
            float dist2 = dot(delta, delta);
            if (dist2 < bestDist2) {
                bestDist2 = dist2;
                bestCenter = centerPx;
            }
        }
    }

    return vec3(bestCenter, rowHeight);
}
`, `
vec3 ${fn.gridPlacement}(vec2 fragCoord) {
    int layoutMode = ${control("grid_layout").sample()};
    float cellSize = max(${fn.decodeCellSize}(${cellSize.sample()}), 1.0);
    float jitterAmount = clamp(${control("jitter").sample()}, 0.0, 0.45);

    if (layoutMode == 2) {
        return ${fn.hexPlacement}(fragCoord, cellSize, jitterAmount);
    }

    return ${fn.squarePlacement}(fragCoord, cellSize, jitterAmount, layoutMode == 1);
}
`, `
vec3 ${fn.gridUv}(vec2 fragCoord) {
    vec3 placement = ${fn.gridPlacement}(fragCoord);
    float iconScale = clamp(${control("icon_scale").sample()}, 0.3, 1.0);
    float padding = clamp((1.0 - iconScale) * 0.5, 0.0, 0.49);
    vec2 centerPx = placement.xy;
    float footprint = max(placement.z, 1.0);
    vec2 local = (fragCoord - centerPx) / vec2(footprint) + 0.5;

    vec2 spacingVec = vec2(padding);
    vec2 feather = max(fwidth(local), vec2(1e-4));

    vec2 lowMask = smoothstep(spacingVec - feather, spacingVec + feather, local);
    vec2 highMask = 1.0 - smoothstep(vec2(1.0) - spacingVec - feather, vec2(1.0) - spacingVec + feather, local);
    float inside = lowMask.x * lowMask.y * highMask.x * highMask.y;

    vec2 denom = max(vec2(1.0) - 2.0 * spacingVec, vec2(1e-5));
    vec2 paddedUv = clamp((local - spacingVec) / denom, 0.0, 1.0);

    return vec3(paddedUv.x, 1.0 - paddedUv.y, inside);
}
`, `
vec2 ${fn.cellCenterUv}(vec2 dataUv) {
    vec2 centerPx = ${fn.gridPlacement}(gl_FragCoord.xy).xy;
    vec2 deltaPx = centerPx - gl_FragCoord.xy;
    return dataUv + dFdx(dataUv) * deltaPx.x + dFdy(dataUv) * deltaPx.y;
}
`, this._buildIconSamplerFunction(context, fn.sampleIcon, classCount)];

            const slider = threshold.webGLVariableName;
            const sliderMask = (valueExpr) =>
                `sample_advanced_slider(${valueExpr}, ${slider}_breaks, ${slider}_mask, true, ${slider}_min)`;

            const chan = n("chan");
            const grid = n("grid");
            const centerUv = n("center_uv");
            const centerChan = n("center_chan");
            const centerMask = n("center_mask");
            const classRatio = n("class_ratio");
            const classIndex = n("class_index");
            const icon = n("icon");
            const visible = n("visible");
            const color = n("color");

            // breakCount = classCount - 1. The slider returns i / breakCount as a positional ratio
            // (maskOnly=false), so multiplying by breakCount and rounding recovers the integer
            // interval index. With one class there are no breaks; the index is statically 0.
            const breakCount = classCount - 1;
            const classIndexExpr = breakCount === 0 ?
                "0" :
                `int(floor(${classRatio} * float(${breakCount}) + 0.5))`;

            // Derivatives (fwidth / dFdx / dFdy in the helpers) are evaluated before any branching.
            const statements = [`
vec4 ${color} = vec4(0.0);

float ${chan} = ${sampleAt("v_texture_coords")};
vec3 ${grid} = ${fn.gridUv}(gl_FragCoord.xy);
vec2 ${centerUv} = ${fn.cellCenterUv}(v_texture_coords);

if (${grid}.z > 0.0) {
    float ${centerChan} = ${sampleAt(centerUv)};
    float ${centerMask} = ${sliderMask(centerChan)};
    float ${classRatio} = ${threshold.sample(centerChan, "float")};

    if (step(0.05, ${centerMask}) > 0.0) {
        int ${classIndex} = ${classIndexExpr};
        vec4 ${icon} = ${fn.sampleIcon}(${classIndex}, ${grid}.xy);
        float ${visible} = ${control("clip_icons").sample()} ? step(0.05, ${sliderMask(chan)}) : 1.0;

        ${color} = vec4(${icon}.rgb, ${icon}.a * ${visible} * ${grid}.z);
    }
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

        /**
         * @private
         * @returns {string} GLSL function returning the icon sample for a class index.
         */
        _buildIconSamplerFunction(context, fnName, classCount) {
            const branches = [];
            let fallbackExpr = "vec4(0.0)";

            for (let index = 0; index < classCount; index++) {
                const iconControl = context.getControl(this, `icon${index}`);
                if (!iconControl || typeof iconControl.sample !== "function") {
                    continue;
                }
                const sampleExpr = iconControl.sample("localUv", "vec2");
                fallbackExpr = sampleExpr;
                branches.push(index === 0 ?
                    `if (classIndex <= 0) { return ${sampleExpr}; }` :
                    `if (classIndex == ${index}) { return ${sampleExpr}; }`);
            }

            return `
vec4 ${fnName}(int classIndex, vec2 localUv) {
    ${branches.join("\n    ")}
    return ${fallbackExpr};
}
`;
        }

        /**
         * Rebuilds when the number of breaks (and so of classes) changes; a plain break move
         * only needs a redraw, since the GLSL re-classifies from the slider uniforms.
         *
         * @param {ShaderNodeInitContext} context
         */
        init(context) {
            const threshold = context.getControl(this, "threshold");

            if (!threshold || typeof threshold.on !== "function") {
                return;
            }

            threshold.on("breaks", (raw) => {
                const nextClassCount = Array.isArray(raw) ?
                    clampClassCount(raw.length + 1) :
                    this._getClassCount(threshold);

                if (nextClassCount !== this._compiledClassCount) {
                    context.rebuild();
                    return;
                }

                context.invalidate();
            }, true);
        }

        static outputDocs() {
            return [
                {
                    shape: new Map([
                        ["color", {
                            description: "Icon of the class at the marker cell center; transparent where the class is masked or between icons.",
                            types: [{ type: "vec4" }],
                        }],
                    ]),
                },
            ];
        }
    }
);

$.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("iconmap", {
    nodes: {
        icons: {
            type: "iconmap",
            params: { sourceIndex: 0, channelIndex: 0 },
        },
    },
    output: "icons.color",
});

})(OpenSeadragon);
