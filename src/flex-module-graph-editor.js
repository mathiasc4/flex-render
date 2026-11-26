(function($) {

    /**
     * Construction options for ShaderModuleGraphEditor.
     *
     * @typedef {object} ShaderModuleGraphEditorOptions
     * @property {HTMLElement} container - DOM element that receives the editor UI.
     * @property {number | string} [width="100%"] - Initial editor width.
     * @property {number | string} [height=480] - Initial editor height.
     * @property {object} [LiteGraph] - LiteGraph namespace object.
     * @property {Function} [onDraftChange] - Handler registered for draft-change events.
     * @property {Function} [onSelectionChange] - Handler registered for selection-change events.
     * @property {Function} [onDiagnosticsChange] - Handler registered for diagnostics-change events.
     * @property {Function} [onApply] - Handler registered for apply events.
     * @property {Function} [onApplyFailed] - Handler registered for apply-failed events.
     * @property {object|Function} [analysisOwner] - ShaderModule owner object, or function returning one, used by the graph analyzer.
     * @property {ShaderModuleGraphEditorPreviewProvider} [previewProvider] - Optional provider for output-slot preview availability and rendering.
     * @property {object} moduleRegistry - Optional module registry override.
     */

    /**
     * Request passed from ShaderModuleGraphEditor to a preview provider.
     *
     * @typedef {object} ShaderModuleGraphEditorPreviewRequest
     * @property {object} editor - Editor instance issuing the request.
     * @property {string} nodeId - Modular graph node id.
     * @property {string} output - Module output name.
     * @property {string} outputType - Module output value type.
     * @property {object} [graphConfig] - Defensive copy of the draft graph config, present for render requests.
     * @property {?object} [analysis] - Last graph analysis result available to the editor.
     */

    /**
     * Provider used by ShaderModuleGraphEditor to expose output previews.
     *
     * Availability checks should be synchronous and cheap because they may run while
     * drawing LiteGraph nodes. Rendering may return either a value or a Promise.
     *
     * @typedef {object} ShaderModuleGraphEditorPreviewProvider
     * @property {Function} isNodePreviewAvailable - Return true when the requested output should show a preview button.
     * @property {Function} renderNodePreview - Render the requested output preview and return a structured result object.
     */

    /**
     * Result returned by ShaderModuleGraphEditor#apply.
     *
     * @typedef {object} ShaderModuleGraphEditorApplyResult
     * @property {boolean} ok - Whether the draft can be applied.
     * @property {object} graphConfig - Copy of the draft graph config.
     * @property {?object} analysis - Last graph config analysis result.
     * @property {object[]} diagnostics - Diagnostics produced while applying.
     * @property {boolean} changed - Whether the draft differs from the current apply baseline.
     */

    /**
     * Standalone visual editor for modular ShaderLayer graph configs.
     *
     * The editor owns DOM, LiteGraph lifecycle, and draft graph state. It does
     * not mutate live ShaderLayer, FlexRenderer, or FlexDrawer state directly.
     * Callers load or edit a draft graph, inspect diagnostics, and use apply()
     * to receive a validated graph config for their own commit/rebuild flow.
     */
    $.FlexRenderer.ShaderModuleGraphEditor = class extends $.EventSource {
        /**
         * Create a module graph editor.
         *
         * @param {ShaderModuleGraphEditorOptions} options - Editor options.
         * @throws {TypeError} Thrown when required options are missing or invalid.
         */
        constructor(options = {}) {
            super();

            if (!options.container || options.container.nodeType !== 1) {
                throw new TypeError("ShaderModuleGraphEditor requires options.container to be an HTMLElement.");
            }

            /**
             * LiteGraph namespace object.
             *
             * @private
             * @type {object}
             */
            this.LiteGraph = options.LiteGraph;

            if (!this.LiteGraph) {
                if (!window.LiteGraph) {
                    throw new TypeError("ShaderModuleGraphEditor requires LiteGraph.");
                }

                this.LiteGraph = window.LiteGraph;
            }

            /**
             * LiteGraph graph constructor.
             *
             * @private
             * @type {Function}
             */
            this.LGraph = this.LiteGraph.LGraph;

            /**
             * LiteGraph canvas constructor.
             *
             * @private
             * @type {Function}
             */
            this.LGraphCanvas = this.LiteGraph.LGraphCanvas;

            /**
             * LiteGraph base node constructor.
             *
             * @private
             * @type {Function}
             */
            this.LGraphNode = this.LiteGraph.LGraphNode;

            /**
             * DOM element that owns the editor UI.
             *
             * @type {HTMLElement}
             */
            this.container = options.container;

            /**
             * Whether destroy has completed.
             *
             * @private
             * @type {boolean}
             */
            this._destroyed = false;

            /**
             * Draft reset/apply baseline.
             *
             * @private
             * @type {object}
             */
            this._sourceGraphConfig = this._cloneGraphConfig(options.graphConfig || {});

            /**
             * Mutable draft graph config owned by the editor.
             *
             * @private
             * @type {object}
             */
            this._draftGraphConfig = this._cloneGraphConfig(this._sourceGraphConfig);

            /**
             * Last graph analysis result.
             *
             * @private
             * @type {?object}
             */
            this._analysis = null;

            /**
             * Last analyzer diagnostics.
             *
             * @private
             * @type {object[]}
             */
            this._diagnostics = [];

            /**
             * ShaderModule owner object, or function returning one, used for analysis.
             *
             * @private
             * @type {object|Function|null}
             */
            this._analysisOwner = options.analysisOwner || null;

            /**
             * Provider used to determine output-preview availability and render previews.
             *
             * @private
             * @type {?ShaderModuleGraphEditorPreviewProvider}
             */
            this._previewProvider = options.previewProvider || null;

            /**
             * Currently open preview popover, or null when no preview is visible.
             *
             * @private
             * @type {?HTMLElement}
             */
            this._activePreviewPopover = null;

            /**
             * Document-level handler used to close preview popovers on outside clicks.
             *
             * @private
             * @type {?Function}
             */
            this._previewOutsidePointerHandler = null;

            /**
             * Selected module node id, or null when no graph node is selected.
             *
             * @private
             * @type {?string}
             */
            this._selectedModuleId = null;

            /**
             * Module registry used by the palette and graph adapter.
             *
             * @private
             * @type {object}
             */
            this.moduleRegistry = options.moduleRegistry || $.FlexRenderer.ShaderModuleRegistry;

            /**
             * LiteGraph nodes keyed by modular graph node id.
             *
             * @private
             * @type {Object<string, object>}
             */
            this._liteNodesById = {};

            /**
             * Internal id used by the Graph Output node.
             *
             * @private
             * @type {string}
             */
            this._graphOutputNodeId = "__output";

            /**
             * Whether LiteGraph is currently being rebuilt from draft config.
             *
             * @private
             * @type {boolean}
             */
            this._renderingDraftGraph = false;

            /**
             * Whether a controlled draft node removal is already in progress.
             *
             * @private
             * @type {boolean}
             */
            this._removingNodeFromDraft = false;

            /**
             * Whether the module palette panel is collapsed.
             *
             * @private
             * @type {boolean}
             */
            this._palettePanelCollapsed = false;

            /**
             * Whether the inspector panel is collapsed.
             *
             * @private
             * @type {boolean}
             */
            this._inspectorPanelCollapsed = false;

            this._registerOptionHandlers(options);

            this._ensureDefaultStyles();

            this._buildDom();
            this._createLiteGraph(this.canvas);
            this._renderModulePalette();
            this._renderModuleInspector();
            this._renderDraftGraph();

            this.analyze();

            this.resize(options.width || "100%", options.height || 480);
        }

        /**
         * Return a defensive copy of the current draft graph config.
         *
         * @returns {object} Draft graph config.
         */
        getDraftGraphConfig() {
            if (!this._destroyed && this.graph) {
                this._storeDraftGraphLayout();
            }

            return this._cloneGraphConfig(this._draftGraphConfig);
        }

        /**
         * Replace the current draft graph config.
         *
         * @param {object} graphConfig - New draft graph config.
         * @param {object} [options={}] - Draft replacement options.
         * @param {boolean} [options.updateSource=false] - Whether to also replace the reset/apply baseline.
         * @param {string} [options.reason="set-draft-graph-config"] - Event reason.
         * @returns {object} Defensive copy of the current draft.
         */
        setDraftGraphConfig(graphConfig, options = {}) {
            this._assertNotDestroyed();

            this._closePreviewPopover();

            this._draftGraphConfig = this._cloneGraphConfig(graphConfig || {});

            if (options.updateSource) {
                this._sourceGraphConfig = this._cloneGraphConfig(this._draftGraphConfig);
            }

            this._renderDraftGraph();
            this.analyze();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: options.reason || "set-draft-graph-config"
            });

            return this.getDraftGraphConfig();
        }

        /**
         * Restore the draft graph to the last supplied or applied baseline.
         *
         * @returns {object} Defensive copy of the reset draft.
         */
        resetDraftGraphConfig() {
            return this.setDraftGraphConfig(this._sourceGraphConfig, {
                reason: "reset-draft"
            });
        }

        /**
         * Add a new module node to the draft graph.
         *
         * @param {string} moduleType - Registered ShaderModule type.
         * @param {object} [options={}] - Add options.
         * @param {number} [options.x] - Initial graph-space x position.
         * @param {number} [options.y] - Initial graph-space y position.
         * @param {string} [options.label] - Optional editor display label.
         * @returns {string | null} ID of created node, or null when the module type is unknown.
         */
        addModuleNode(moduleType, options = {}) {
            this._assertNotDestroyed();

            const ModuleClass = this._getModuleClass(moduleType);

            if (!ModuleClass) {
                $.console.warn(`ShaderModuleGraphEditor.addModuleNode: Unknown module type '${moduleType}'.`);
                return null;
            }

            this._storeDraftGraphLayout();

            const graphConfig = this._draftGraphConfig;

            if (!graphConfig.nodes || typeof graphConfig.nodes !== "object" || Array.isArray(graphConfig.nodes)) {
                graphConfig.nodes = {};
            }

            const nodeId = this._createUniqueNodeId(moduleType);

            graphConfig.nodes[nodeId] = {
                type: moduleType,
                params: ModuleClass.defaultParams(),
                controls: ModuleClass.defaultControlConfigs(),
            };

            if (!graphConfig.editor || typeof graphConfig.editor !== "object" || Array.isArray(graphConfig.editor)) {
                graphConfig.editor = {};
            }

            if (!graphConfig.editor.nodes || typeof graphConfig.editor.nodes !== "object" || Array.isArray(graphConfig.editor.nodes)) {
                graphConfig.editor.nodes = {};
            }

            const position = this._getNewNodePosition(options);

            graphConfig.editor.nodes[nodeId] = {
                x: position.x,
                y: position.y
            };

            if (typeof options.label === "string") {
                const trimmed = options.label.trim();

                if (trimmed) {
                    graphConfig.editor.nodes[nodeId].label = trimmed;
                }
            }

            this._selectedModuleId = nodeId;

            this._renderDraftGraph();

            this.analyze();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "add-module-node",
                nodeId: nodeId,
                moduleType: moduleType
            });

            return nodeId;
        }

        /**
         * Remove a module node from the draft graph.
         *
         * References from other module inputs and graph.output are removed when
         * they point to the deleted node.
         *
         * @param {string} nodeId - Module node id to remove.
         * @returns {boolean} True when a node was removed.
         */
        removeModuleNode(nodeId) {
            this._assertNotDestroyed();

            if (!nodeId || nodeId === this._graphOutputNodeId) {
                return false;
            }

            this._storeDraftGraphLayout();

            const graphConfig = this._draftGraphConfig;

            if (!graphConfig.nodes || !graphConfig.nodes[nodeId]) {
                return false;
            }

            delete graphConfig.nodes[nodeId];

            if (graphConfig.editor && graphConfig.editor.nodes) {
                delete graphConfig.editor.nodes[nodeId];
            }

            this._removeReferencesToNode(nodeId);

            if (this._selectedModuleId === nodeId) {
                this._selectedModuleId = null;
            }

            this._removingNodeFromDraft = true;

            try {
                this._renderDraftGraph();
            } finally {
                this._removingNodeFromDraft = false;
            }

            this.analyze();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "remove-module-node",
                nodeId: nodeId
            });

            return true;
        }

        /**
         * Set an editor-only display label for a module node.
         *
         * The executable node id is not changed. The label is stored in
         * graph.editor.nodes[nodeId].label.
         *
         * @param {string} nodeId - Module node id.
         * @param {string} label - Display label. Empty labels remove the saved label.
         * @returns {boolean} True when the label was updated.
         */
        setNodeLabel(nodeId, label) {
            this._assertNotDestroyed();

            const graphConfig = this._draftGraphConfig;

            if (!nodeId || !graphConfig.nodes || !graphConfig.nodes[nodeId]) {
                return false;
            }

            this._storeDraftGraphLayout();

            if (!graphConfig.editor || typeof graphConfig.editor !== "object" || Array.isArray(graphConfig.editor)) {
                graphConfig.editor = {};
            }

            if (!graphConfig.editor.nodes || typeof graphConfig.editor.nodes !== "object" || Array.isArray(graphConfig.editor.nodes)) {
                graphConfig.editor.nodes = {};
            }

            const layout = graphConfig.editor.nodes[nodeId] || {};
            const nextLabel = String(label || "").trim();

            if (nextLabel) {
                layout.label = nextLabel;
            } else {
                delete layout.label;
            }

            graphConfig.editor.layoutVersion = 1;
            graphConfig.editor.nodes[nodeId] = layout;

            const liteNode = this._liteNodesById[nodeId];

            if (liteNode) {
                liteNode.title = this._getNodeDisplayTitle(nodeId, graphConfig.nodes[nodeId], layout);
            }

            this._renderModuleInspector();

            if (this.graphCanvas && typeof this.graphCanvas.draw === "function") {
                this.graphCanvas.draw(true, true);
            }

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "set-node-label",
                nodeId: nodeId
            });

            return true;
        }

        /**
         * Patch one module-local control config in the draft graph.
         *
         * The stored value becomes an object so it can carry both the selected UI
         * control type and common control parameters such as default/min/max/step.
         *
         * @param {string} nodeId - Module node id.
         * @param {string} controlName - Module control name.
         * @param {object} patch - Control params to merge.
         * @returns {boolean} True when the control config was updated.
         */
        setModuleControlParams(nodeId, controlName, patch) {
            this._assertNotDestroyed();

            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];
            const ModuleClass = nodeConfig ? this._getModuleClass(nodeConfig.type) : null;
            const controlDefinition = this._getModuleControlDefinition(ModuleClass, controlName);

            if (!nodeConfig || !controlDefinition || !patch || typeof patch !== "object") {
                return false;
            }

            if (!nodeConfig.params || typeof nodeConfig.params !== "object" || Array.isArray(nodeConfig.params)) {
                nodeConfig.params = {};
            }

            const current = this._getStoredControlParams(nodeConfig, controlName, controlDefinition);
            nodeConfig.params[controlName] = $.extend(true, {}, current, patch);

            this.analyze();
            this._renderModuleInspector();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "set-module-control-params",
                nodeId: nodeId,
                controlName: controlName
            });

            return true;
        }

        /**
         * Analyze the current draft graph.
         *
         * @returns {?object} Last analysis result.
         */
        analyze() {
            this._assertNotDestroyed();

            const Analyzer = $.FlexRenderer.ShaderModuleGraphAnalyzer;
            const owner = this._getAnalysisOwner();
            const graphConfig = this.getDraftGraphConfig();

            if (!Analyzer || typeof Analyzer.analyze !== "function") {
                this._analysis = null;
                this._diagnostics = [{
                    severity: "error",
                    code: "graph-analyzer-unavailable",
                    message: "ShaderModuleGraphAnalyzer.analyze(...) is not available in the current FlexRenderer build.",
                    path: [],
                    details: {}
                }];
            } else {
                try {
                    this._analysis = Analyzer.analyze(owner, graphConfig);
                    this._diagnostics = Array.isArray(this._analysis.diagnostics) ?
                        this._analysis.diagnostics.slice() :
                        [];
                } catch (error) {
                    this._analysis = null;
                    this._diagnostics = [{
                        severity: "error",
                        code: "graph-analyzer-threw",
                        message: error && error.message ? error.message : String(error),
                        path: [],
                        details: {
                            error: String(error)
                        }
                    }];
                }
            }

            this._renderDiagnostics();
            this._applyDiagnosticHighlights();

            this.raiseEvent("diagnostics-change", {
                analysis: this._analysis,
                diagnostics: this._diagnostics.slice(),
                reason: "analyze-draft-graph"
            });

            return this._analysis;
        }

        /**
         * Validate and return the current draft without mutating renderer state.
         *
         * The returned graph config is safe for the caller to commit only when
         * result.ok is true. Invalid drafts remain editable and are reported
         * through result.diagnostics and the apply-failed event.
         *
         * @returns {ShaderModuleGraphEditorApplyResult} Apply result.
         */
        apply() {
            this._assertNotDestroyed();

            this._storeDraftGraphLayout();

            const analysis = this.analyze();
            const graphConfig = this.getDraftGraphConfig();
            const diagnostics = this._diagnostics.slice();
            const ok = !!analysis && analysis.ok === true && !diagnostics.some((diagnostic) => diagnostic.severity === "error");
            const changed = JSON.stringify(this._sourceGraphConfig) !== JSON.stringify(graphConfig);

            const result = {
                ok: ok,
                graphConfig: graphConfig,
                analysis: analysis,
                diagnostics: diagnostics,
                changed: changed
            };

            if (!ok) {
                this.raiseEvent("apply-failed", result);
                return result;
            }

            this._sourceGraphConfig = this._cloneGraphConfig(graphConfig);
            this.raiseEvent("apply", result);

            return result;
        }

        /**
         * Resize the editor and LiteGraph canvas.
         *
         * Call this after the host changes the editor container size or visibility.
         *
         * @param {number | string} [width] - New editor width. Omit to keep the current root width.
         * @param {number | string} [height] - New editor height. Omit to keep the current root height.
         * @returns {void}
         */
        resize(width = undefined, height = undefined) {
            this._assertNotDestroyed();

            if (width !== undefined) {
                this.root.style.width = typeof width === "number" ? `${width}px` : width;
            }

            if (height !== undefined) {
                this.root.style.height = typeof height === "number" ? `${height}px` : height;
            }

            const rect = this.canvasHost.getBoundingClientRect();
            const canvas = this.canvas;

            canvas.width = Math.max(1, Math.floor(rect.width || 1));
            canvas.height = Math.max(1, Math.floor(rect.height || 1));
            canvas.style.width = "100%";
            canvas.style.height = "100%";

            if (this.graphCanvas && typeof this.graphCanvas.resize === "function") {
                this.graphCanvas.resize();
            }

            if (this.graphCanvas && typeof this.graphCanvas.draw === "function") {
                this.graphCanvas.draw(true, true);
            }
        }

        /**
         * Destroy editor DOM and LiteGraph objects owned by this instance.
         *
         * @returns {void}
         */
        destroy() {
            if (this._destroyed) {
                return;
            }

            this._destroyed = true;

            this._closePreviewPopover();

            if (this.graphCanvas && typeof this.graphCanvas.stopRendering === "function") {
                this.graphCanvas.stopRendering();
            }

            if (this.graph && typeof this.graph.stop === "function") {
                this.graph.stop();
            }

            this.graphCanvas = null;
            this.graph = null;

            if (this.root && this.root.parentNode) {
                this.root.parentNode.removeChild(this.root);
            }

            this.raiseEvent("destroy", {});
            this.container = null;
        }

        /**
         * Register callback options as event handlers.
         *
         * @private
         * @param {ShaderModuleGraphEditorOptions} options - Editor options.
         * @returns {void}
         */
        _registerOptionHandlers(options) {
            const callbacks = {
                "draft-change": options.onDraftChange,
                "selection-change": options.onSelectionChange,
                "diagnostics-change": options.onDiagnosticsChange,
                apply: options.onApply,
                "apply-failed": options.onApplyFailed
            };

            for (const eventName in callbacks) {
                if (typeof callbacks[eventName] === "function") {
                    this.addHandler(eventName, callbacks[eventName]);
                }
            }
        }

        /**
         * Create the editor DOM structure.
         *
         * @private
         * @returns {void}
         */
        _buildDom() {
            /**
             * Root editor element.
             *
             * @private
             * @type {HTMLElement}
             */
            this.root = document.createElement("div");
            this.root.className = "fr-module-graph-editor";

            /**
             * Canvas host element.
             *
             * @private
             * @type {HTMLElement}
             */
            this.canvasHost = document.createElement("div");
            this.canvasHost.className = "fr-module-graph-editor__canvas-host";

            /**
             * LiteGraph canvas element.
             *
             * @private
             * @type {HTMLCanvasElement}
             */
            this.canvas = document.createElement("canvas");
            this.canvas.className = "fr-module-graph-editor__canvas";
            this.canvasHost.appendChild(this.canvas);

            /**
             * Module palette panel.
             *
             * @private
             * @type {HTMLElement}
             */
            this.palette = document.createElement("div");
            this.palette.className = "fr-module-graph-editor__palette";
            this.palette.innerHTML = [
                '<div class="fr-module-graph-editor__palette-header">',
                '<div class="fr-module-graph-editor__section-title">Module Palette</div>',
                '<button type="button" class="fr-module-graph-editor__palette-toggle" title="Collapse module palette panel">‹</button>',
                '</div>',
                '<input class="fr-module-graph-editor__palette-search" type="search" placeholder="Search modules...">',
                '<div class="fr-module-graph-editor__module-list"></div>'
            ].join("");

            this.paletteSearchInput = this.palette.querySelector(".fr-module-graph-editor__palette-search");
            this.paletteModuleList = this.palette.querySelector(".fr-module-graph-editor__module-list");
            this.paletteToggle = this.palette.querySelector(".fr-module-graph-editor__palette-toggle");

            if (this.paletteSearchInput) {
                this.paletteSearchInput.addEventListener("input", () => this._renderModulePalette());
            }

            if (this.paletteToggle) {
                this.paletteToggle.addEventListener("click", () => {
                    this._setPalettePanelCollapsed(!this._palettePanelCollapsed);
                });
            }

            /**
             * Collapsed module palette toggle rail.
             *
             * @private
             * @type {HTMLElement}
             */
            this.paletteRail = document.createElement("button");
            this.paletteRail.type = "button";
            this.paletteRail.className = "fr-module-graph-editor__palette-rail";
            this.paletteRail.title = "Expand module palette panel";
            this.paletteRail.textContent = "▴ Module Palette ▴";
            this.paletteRail.addEventListener("click", () => {
                this._setPalettePanelCollapsed(false);
            });

            /**
             * Module inspector panel.
             *
             * @private
             * @type {HTMLElement}
             */
            this.inspector = document.createElement("div");
            this.inspector.className = "fr-module-graph-editor__inspector";
            this.inspector.innerHTML = [
                '<div class="fr-module-graph-editor__inspector-header">',
                '<div class="fr-module-graph-editor__section-title">Module Inspector</div>',
                '<button type="button" class="fr-module-graph-editor__inspector-toggle" title="Collapse module inspector panel">›</button>',
                '</div>',
                '<div class="fr-module-graph-editor__empty-state">No node selected.</div>',
                '<div class="fr-module-graph-editor__diagnostics"></div>'
            ].join("");

            this.inspectorToggle = this.inspector.querySelector(".fr-module-graph-editor__inspector-toggle");

            if (this.inspectorToggle) {
                this.inspectorToggle.addEventListener("click", () => {
                    this._setInspectorPanelCollapsed(!this._inspectorPanelCollapsed);
                });
            }

            /**
             * Collapsed module inspector toggle rail.
             *
             * @private
             * @type {HTMLElement}
             */
            this.inspectorRail = document.createElement("button");
            this.inspectorRail.type = "button";
            this.inspectorRail.className = "fr-module-graph-editor__inspector-rail";
            this.inspectorRail.title = "Expand module inspector panel";
            this.inspectorRail.textContent = "▴ Module Inspector ▴";
            this.inspectorRail.addEventListener("click", () => {
                this._setInspectorPanelCollapsed(false);
            });

            this.root.appendChild(this.palette);
            this.root.appendChild(this.paletteRail);
            this.root.appendChild(this.canvasHost);
            this.root.appendChild(this.inspectorRail);
            this.root.appendChild(this.inspector);

            this.container.appendChild(this.root);
        }

        /**
         * Create the LiteGraph graph and canvas objects.
         *
         * @private
         * @param {HTMLCanvasElement} canvas - Canvas element to use as LiteGraph canvas.
         * @returns {void}
         */
        _createLiteGraph(canvas) {
            /**
             * LiteGraph graph instance.
             *
             * @private
             * @type {object}
             */
            this.graph = new this.LGraph();

            /**
             * LiteGraph canvas controller.
             *
             * @private
             * @type {object}
             */
            this.graphCanvas = new this.LGraphCanvas(canvas, this.graph);

            this.graphCanvas.onNodeSelected = (node) => {
                this._selectedModuleId = node && node.properties ? node.properties.moduleNodeId || null : null;
                this._renderModuleInspector();
                this.raiseEvent("selection-change", {
                    nodeId: this._selectedModuleId
                });
            };

            this.graphCanvas.onNodeDeselected = () => {
                this._selectedModuleId = null;
                this._renderModuleInspector();
                this.raiseEvent("selection-change", {
                    nodeId: null
                });
            };
        }

        /**
         * Render the current draft graph into LiteGraph.
         *
         * @private
         * @returns {void}
         */
        _renderDraftGraph() {
            this._storeDraftGraphLayout();

            this._renderingDraftGraph = true;

            try {
                if (typeof this.graph.clear === "function") {
                    this.graph.clear();
                }

                this._liteNodesById = {};

                const graphConfig = this._draftGraphConfig;

                const nodes = graphConfig.nodes || {};
                const editor = graphConfig.editor || {};
                const layoutNodes = editor.nodes || {};

                let index = 0;

                for (const nodeId of Object.keys(nodes)) {
                    const nodeConfig = nodes[nodeId] || {};
                    const node = this._createGraphNode(nodeId, nodeConfig, index, layoutNodes[nodeId]);

                    this.graph.add(node);
                    this._liteNodesById[nodeId] = node;

                    index++;
                }

                const graphOutputNode = this._createGraphOutputNode(layoutNodes[this._graphOutputNodeId], index);

                this.graph.add(graphOutputNode);
                this._liteNodesById[this._graphOutputNodeId] = graphOutputNode;

                this._connectDraftGraphLinks();

                if (this._selectedModuleId && this._liteNodesById[this._selectedModuleId] && typeof this.graphCanvas.selectNode === "function") {
                    this.graphCanvas.selectNode(this._liteNodesById[this._selectedModuleId]);
                }

                if (typeof this.graphCanvas.draw === "function") {
                    this.graphCanvas.draw(true, true);
                }
            } finally {
                this._renderingDraftGraph = false;
            }
        }

        /**
         * Render the module palette.
         *
         * @private
         * @returns {void}
         */
        _renderModulePalette() {
            if (!this.paletteModuleList || !this.moduleRegistry || typeof this.moduleRegistry.availableShaderModules !== "function") {
                return;
            }

            const query = ((this.paletteSearchInput && this.paletteSearchInput.value) || "").toLowerCase();
            const modules = this.moduleRegistry.availableShaderModules();

            this.paletteModuleList.textContent = "";

            for (const ModuleClass of modules) {
                const type = ModuleClass.type();
                const name = typeof ModuleClass.name === "function" ? ModuleClass.name() : type;
                const description = typeof ModuleClass.description === "function" ? ModuleClass.description() : "";

                const haystack = `${type} ${name} ${description}`.toLowerCase();

                if (query && !haystack.includes(query)) {
                    continue;
                }

                const item = document.createElement("button");
                item.type = "button";
                item.className = "fr-module-graph-editor__module-item";
                item.innerHTML = [
                    `<span class="fr-module-graph-editor__module-name">${this._escapeHtml(name)}</span>`,
                    `<span class="fr-module-graph-editor__module-type">${this._escapeHtml(type)}</span>`
                ].join("");

                item.addEventListener("click", () => {
                    this.addModuleNode(type);
                });

                if (description) {
                    item.title = description;
                }

                this.paletteModuleList.appendChild(item);
            }
        }

        /**
         * Render the module inspector.
         *
         * @private
         * @returns {void}
         */
        _renderModuleInspector() {
            if (!this.inspector) {
                return;
            }

            const selectedModuleId = this._selectedModuleId;
            const graphConfig = this._draftGraphConfig;
            const moduleConfig = graphConfig.nodes && graphConfig.nodes[selectedModuleId];

            if (!selectedModuleId || !moduleConfig) {
                this.inspector.innerHTML = [
                    this._renderInspectorHeaderHtml(),
                    '<div class="fr-module-graph-editor__empty-state">No module node selected.</div>',
                    '<div class="fr-module-graph-editor__diagnostics"></div>'
                ].join("");
                this._renderDiagnostics();
                this._bindInspectorToggle();
                return;
            }

            const ModuleClass = this._getModuleClass(moduleConfig.type);
            const name = ModuleClass && typeof ModuleClass.name === "function" ? ModuleClass.name() : moduleConfig.type;
            const description = ModuleClass && typeof ModuleClass.description === "function" ? ModuleClass.description() : "";

            this.inspector.innerHTML = [
                this._renderInspectorHeaderHtml(),
                '<div class="fr-module-graph-editor__field">',
                '<label for="fr-module-graph-editor-label">Label</label>',
                `<input id="fr-module-graph-editor-label" class="fr-module-graph-editor__label-input" type="text" value="${this._escapeHtml(this._getEditorNodeLabel(selectedModuleId) || name || selectedModuleId)}">`,
                '</div>',
                '<div class="fr-module-graph-editor__field">',
                '<label>Node ID</label>',
                `<code>${this._escapeHtml(selectedModuleId)}</code>`,
                '</div>',
                '<div class="fr-module-graph-editor__field">',
                '<label>Module type</label>',
                `<code>${this._escapeHtml(moduleConfig.type || "unknown")}</code>`,
                '</div>',
                description ? `<p class="fr-module-graph-editor__description">${this._escapeHtml(description)}</p>` : "",
                this._renderParamsInspectorHtml(ModuleClass, moduleConfig),
                this._renderControlInspectorHtml(selectedModuleId, moduleConfig, ModuleClass),
                '<button type="button" class="fr-module-graph-editor__danger-button">Remove node</button>',
                '<div class="fr-module-graph-editor__diagnostics"></div>'
            ].join("");

            this._renderDiagnostics();

            this._bindInspectorToggle();

            const labelInput = this.inspector.querySelector(".fr-module-graph-editor__label-input");

            if (labelInput) {
                labelInput.addEventListener("change", () => {
                    this.setNodeLabel(selectedModuleId, labelInput.value);
                });
            }

            const removeButton = this.inspector.querySelector(".fr-module-graph-editor__danger-button");

            if (removeButton) {
                removeButton.addEventListener("click", () => {
                    this.removeModuleNode(selectedModuleId);
                });
            }

            this._bindSourceChannelInspectorEvents(selectedModuleId);
            this._bindControlInspectorEvents(selectedModuleId);
        }

        /**
         * Collapse or expand the module palette panel.
         *
         * @private
         * @param {boolean} collapsed - Whether the palette should be collapsed.
         * @returns {void}
         */
        _setPalettePanelCollapsed(collapsed) {
            this._palettePanelCollapsed = collapsed === true;

            if (this.root) {
                this.root.classList.toggle("fr-module-graph-editor--modules-collapsed", this._palettePanelCollapsed);
            }

            if (this.paletteToggle) {
                this.paletteToggle.textContent = this._palettePanelCollapsed ? "›" : "‹";
                this.paletteToggle.title = this._palettePanelCollapsed ? "Expand modules panel" : "Collapse modules panel";
            }

            this._resizeAfterPanelLayoutChange();
        }

        /**
         * Collapse or expand the module inspector panel.
         *
         * @private
         * @param {boolean} collapsed - Whether the inspector should be collapsed.
         * @returns {void}
         */
        _setInspectorPanelCollapsed(collapsed) {
            this._inspectorPanelCollapsed = collapsed === true;

            if (this.root) {
                this.root.classList.toggle("fr-module-graph-editor--inspector-collapsed", this._inspectorPanelCollapsed);
            }

            if (this.inspectorToggle) {
                this.inspectorToggle.textContent = this._inspectorPanelCollapsed ? "‹" : "›";
                this.inspectorToggle.title = this._inspectorPanelCollapsed ? "Expand inspector panel" : "Collapse inspector panel";
            }

            this._resizeAfterPanelLayoutChange();
        }

        /**
         * Resize LiteGraph after CSS grid panel layout changes have applied.
         *
         * @private
         * @returns {void}
         */
        _resizeAfterPanelLayoutChange() {
            this.resize();

            window.requestAnimationFrame(() => {
                if (!this._destroyed) {
                    this.resize();
                }
            });
        }

        /**
         * Store current LiteGraph positions in graph.editor metadata.
         *
         * @private
         * @returns {void}
         */
        _storeDraftGraphLayout() {
            if (this._renderingDraftGraph) {
                return;
            }

            const graphConfig = this._draftGraphConfig;

            if (!graphConfig.editor || typeof graphConfig.editor !== "object" || Array.isArray(graphConfig.editor)) {
                graphConfig.editor = {};
            }

            if (!graphConfig.editor.nodes || typeof graphConfig.editor.nodes !== "object" || Array.isArray(graphConfig.editor.nodes)) {
                graphConfig.editor.nodes = {};
            }

            for (const nodeId of Object.keys(this._liteNodesById)) {
                const node = this._liteNodesById[nodeId];

                if (!node || !node.pos) {
                    continue;
                }

                const previous = graphConfig.editor.nodes[nodeId] || {};
                graphConfig.editor.nodes[nodeId] = $.extend(true, {}, previous, {
                    x: Number(node.pos[0]) || 0,
                    y: Number(node.pos[1]) || 0
                });
            }
        }

        /**
         * Create one LiteGraph node from a ShaderModule node config.
         *
         * @private
         * @param {string} nodeId - Modular graph node id.
         * @param {object} nodeConfig - Modular graph node config.
         * @param {number} index - Fallback layout index.
         * @param {object} [layout] - Saved editor layout for this node.
         * @returns {object | null} LiteGraph node or `null` if it could not be created.
         */
        _createGraphNode(nodeId, nodeConfig, index, layout = undefined) {
            const ModuleClass = this._getModuleClass(nodeConfig.type);
            const title = this._getNodeDisplayTitle(nodeId, nodeConfig, layout);

            const node = new this.LGraphNode(title);

            node.title = title;
            node.size = node.size || [220, 90];
            node.properties = {
                moduleNodeId: nodeId,
                moduleType: nodeConfig.type || null,
                synthetic: false
            };

            node.onConnectionsChange = () => {
                this._handleLiteGraphConnectionChange();
            };

            node.onRemoved = () => {
                this._handleLiteGraphNodeRemoved(nodeId);
            };

            const paramSchemas = ModuleClass.paramSchemas();

            const params = $.extend(
                {},
                ModuleClass.defaultParams(),
                nodeConfig.params,
            );

            const diagnostics = ModuleClass.validateParams(params, paramSchemas);

            let inputPorts = {};
            let outputPorts = {};

            if (!diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
                inputPorts = ModuleClass.resolveInputPorts(params);
                outputPorts = ModuleClass.resolveOutputPorts(params);
            }

            for (const inputPortName of Object.keys(inputPorts)) {
                const inputPort = inputPorts[inputPortName];

                const input = node.addInput(inputPortName, inputPort.type);

                if (input) {
                    input.single = true;
                    input.label = "";
                    input._frLabel = inputPortName;
                }
            }

            for (const outputName of Object.keys(outputPorts)) {
                const outputPort = outputPorts[outputName];

                const output = node.addOutput(outputName, outputPort.type);

                if (output) {
                    output.label = "";
                    output._frLabel = outputName;
                }
            }

            this._applyModuleNodeAutoSize(node, inputPorts, outputPorts);

            node._frPreviewButtons = [];

            node.onDrawForeground = (context) => {
                this._drawPortLabels(node, context);
            };

            node.onMouseDown = (event, localPosition) => {
                const button = this._getOutputPreviewButtonAt(node, localPosition);

                if (!button) {
                    return false;
                }

                this._handleOutputPreviewClick(event, button);
                return true;
            };

            const position = this._getNodePosition(layout, index);
            node.pos = [position.x, position.y];

            return node;
        }

        /**
         * Create the Graph Output node.
         *
         * @private
         * @param {object} [layout] - Saved editor layout.
         * @param {number} index - Fallback layout index.
         * @returns {object} LiteGraph node.
         */
        _createGraphOutputNode(layout = undefined, index = 0) {
            const node = new this.LGraphNode("Graph Output");

            node.title = "Graph Output";
            node.size = node.size || [180, 70];
            node.properties = {
                moduleNodeId: this._graphOutputNodeId,
                moduleType: null,
                synthetic: true
            };

            node.onConnectionsChange = () => {
                this._handleLiteGraphConnectionChange();
            };

            node.onRemoved = () => {
                this._handleLiteGraphNodeRemoved(this._graphOutputNodeId);
            };

            const input = node.addInput("output", "*");

            input.single = true;
            input.label = "";
            input._frLabel = "output";

            node.onDrawForeground = (context) => {
                this._drawPortLabels(node, context);
            };

            const position = this._getNodePosition(layout, index);
            node.pos = [position.x, position.y];

            return node;
        }

        /**
         * Connect LiteGraph links from the draft config.
         *
         * @private
         * @returns {void}
         */
        _connectDraftGraphLinks() {
            const graphConfig = this._draftGraphConfig;

            const nodes = graphConfig.nodes || {};

            for (const nodeId of Object.keys(nodes)) {
                const targetNode = this._liteNodesById[nodeId];
                const inputs = nodes[nodeId] && nodes[nodeId].inputs;

                if (!targetNode || !inputs || typeof inputs !== "object" || Array.isArray(inputs)) {
                    continue;
                }

                for (const inputName of Object.keys(inputs)) {
                    this._connectReference(inputs[inputName], targetNode, inputName);
                }
            }

            const graphOutputNode = this._liteNodesById[this._graphOutputNodeId];

            if (graphOutputNode && typeof graphConfig.output === "string") {
                this._connectReference(graphConfig.output, graphOutputNode, "output");
            }
        }

        /**
         * Connect one source reference to a LiteGraph target input.
         *
         * @private
         * @param {string} reference - Source reference in `{nodeId}.{portName}` form.
         * @param {object} targetNode - Target LiteGraph node.
         * @param {string} inputName - Target input name.
         * @returns {void}
         */
        _connectReference(reference, targetNode, inputName) {
            if (typeof reference !== "string") {
                return;
            }

            const dotIndex = reference.lastIndexOf(".");

            if (dotIndex <= 0 || dotIndex >= reference.length - 1) {
                return;
            }

            const sourceNodeId = reference.slice(0, dotIndex);
            const outputName = reference.slice(dotIndex + 1);
            const sourceNode = this._liteNodesById[sourceNodeId];

            if (!sourceNode || !targetNode) {
                return;
            }

            const outputIndex = this._findSlotIndex(sourceNode.outputs, outputName);
            const inputIndex = this._findSlotIndex(targetNode.inputs, inputName);

            if (outputIndex < 0 || inputIndex < 0 || typeof sourceNode.connect !== "function") {
                return;
            }

            sourceNode.connect(outputIndex, targetNode, inputIndex);
        }

        /**
         * Expand a LiteGraph module node so custom input/output slot labels do not overlap.
         *
         * @private
         * @param {object} node - LiteGraph node.
         * @param {object} inputs - Static module input declarations.
         * @param {object} outputs - Static module output declarations.
         * @returns {void}
         */
        _applyModuleNodeAutoSize(node, inputs, outputs) {
            const canvas = document.createElement("canvas");
            const context = canvas.getContext("2d");

            if (!context) {
                node.size = [
                    Math.max(node.size[0] || 0, 260),
                    Math.max(node.size[1] || 0, 90)
                ];
                return;
            }

            context.font = "normal 12px Arial";

            const inputWidth = this._measureWidestPortContent(context, inputs);
            const outputWidth = this._measureWidestPortContent(context, outputs);
            const previewReserve = this._previewProvider ? 24 : 0;
            const middleGap = 24;
            const horizontalPadding = 32;

            const width = Math.max(
                220,
                Math.ceil(inputWidth + outputWidth + previewReserve + middleGap + horizontalPadding)
            );

            const portCount = Math.max(
                Object.keys(inputs || {}).length,
                Object.keys(outputs || {}).length,
                1
            );

            const height = Math.max(
                node.size && node.size[1] ? node.size[1] : 0,
                42 + portCount * 20
            );

            node.size = [width, height];
        }

        /**
         * Measure the widest custom slot label plus type badge in a port map.
         *
         * @private
         * @param {CanvasRenderingContext2D} context - Canvas context.
         * @param {object} ports - Static module port declarations.
         * @returns {number} Width in pixels.
         */
        _measureWidestPortContent(context, ports) {
            let width = 0;

            for (const portName of Object.keys(ports || {})) {
                const port = ports[portName];

                const labelWidth = context.measureText(portName).width;
                const badgeWidth = this._measureTypeBadge(context, port.type).width;

                width = Math.max(width, labelWidth + 6 + badgeWidth);
            }

            return width;
        }

        /**
         * Draw custom module slot labels, type badges, and output preview buttons.
         *
         * @private
         * @param {object} node - LiteGraph node.
         * @param {CanvasRenderingContext2D} context - LiteGraph canvas context.
         * @returns {void}
         */
        _drawPortLabels(node, context) {
            if (!node) {
                return;
            }

            this._drawInputPortLabels(node, context);
            this._drawOutputPortLabelsAndPreviewButtons(node, context);
        }

        /**
         * Draw custom input slot labels and type badges.
         *
         * @private
         * @param {object} node - LiteGraph node.
         * @param {CanvasRenderingContext2D} context - LiteGraph canvas context.
         * @returns {void}
         */
        _drawInputPortLabels(node, context) {
            if (!Array.isArray(node.inputs) || typeof node.getConnectionPos !== "function") {
                return;
            }

            for (let index = 0; index < node.inputs.length; index++) {
                const input = node.inputs[index];

                if (!input) {
                    continue;
                }

                const slotPosition = node.getConnectionPos(true, index);
                const slotX = slotPosition[0] - node.pos[0];
                const slotY = slotPosition[1] - node.pos[1];
                const label = input._frLabel || input.name || "";
                const type = input.type;

                context.save();
                context.font = "normal 12px Arial";
                context.textAlign = "left";
                context.textBaseline = "middle";

                const labelX = slotX + 12;
                const maxLabelWidth = Math.max(36, node.size[0] * 0.42);
                const labelText = this._truncateCanvasText(context, label, maxLabelWidth);

                context.fillStyle = "#d1d5db";
                context.fillText(labelText, labelX, slotY);

                const labelWidth = context.measureText(labelText).width;
                this._drawTypeBadge(context, type, labelX + labelWidth + 6, slotY);

                context.restore();
            }
        }

        /**
         * Draw custom output slot labels, type badges, and preview buttons.
         *
         * @private
         * @param {object} node - LiteGraph node.
         * @param {CanvasRenderingContext2D} context - LiteGraph canvas context.
         * @returns {void}
         */
        _drawOutputPortLabelsAndPreviewButtons(node, context) {
            node._frPreviewButtons = [];

            if (!Array.isArray(node.outputs) || typeof node.getConnectionPos !== "function") {
                return;
            }

            for (let index = 0; index < node.outputs.length; index++) {
                const output = node.outputs[index];

                if (!output) {
                    continue;
                }

                const slotPosition = node.getConnectionPos(false, index);
                const slotX = slotPosition[0] - node.pos[0];
                const slotY = slotPosition[1] - node.pos[1];
                const label = output._frLabel || output.name || "";
                const outputType = output.type;

                context.save();
                context.font = "normal 12px Arial";
                context.textAlign = "right";
                context.textBaseline = "middle";

                const socketPadding = 12;
                const previewGap = 6;
                const typeGap = 6;
                const buttonSize = 12;
                const rightEdge = slotX - socketPadding;
                const hasPreview = this._isOutputPreviewAvailable(node, output, outputType);
                const previewX = hasPreview ? rightEdge - buttonSize : null;
                const textRight = hasPreview ? previewX - previewGap : rightEdge;

                const typeBadge = this._measureTypeBadge(context, outputType);
                const maxLabelWidth = Math.max(
                    36,
                    node.size[0] * 0.42 - typeBadge.width - typeGap - (hasPreview ? buttonSize + previewGap : 0)
                );
                const labelText = this._truncateCanvasText(context, label, maxLabelWidth);
                // const labelWidth = context.measureText(labelText).width;
                const badgeX = textRight - typeBadge.width;
                const labelX = badgeX - typeGap;

                context.fillStyle = "#d1d5db";
                context.fillText(labelText, labelX, slotY);

                this._drawTypeBadge(context, outputType, badgeX, slotY);

                if (hasPreview) {
                    const button = {
                        x: previewX,
                        y: slotY - buttonSize / 2,
                        width: buttonSize,
                        height: buttonSize,
                        nodeId: node.properties.moduleNodeId,
                        output: output.name,
                        outputType
                    };

                    node._frPreviewButtons.push(button);
                    this._drawPreviewButton(context, button);
                }

                context.restore();
            }
        }

        /**
         * Return whether an output slot should display a preview button.
         *
         * @private
         * @param {object} node - LiteGraph node.
         * @param {object} output - LiteGraph output slot.
         * @param {string} outputType - Output value type.
         * @returns {boolean} True when a preview button should be drawn.
         */
        _isOutputPreviewAvailable(node, output, outputType) {
            if (!this._previewProvider || !node || !node.properties || node.properties.synthetic || !output || !output.name) {
                return false;
            }

            const request = {
                editor: this,
                graphConfig: this._cloneGraphConfig(this._draftGraphConfig),
                nodeId: node.properties.moduleNodeId,
                output: output.name,
                outputType,
                analysis: this._analysis
            };

            try {
                return typeof this._previewProvider.isNodePreviewAvailable === "function" &&
                    this._previewProvider.isNodePreviewAvailable(request) === true;
            } catch (error) {
                return false;
            }
        }

        /**
         * Measure a compact type badge.
         *
         * @private
         * @param {CanvasRenderingContext2D} context - Canvas context.
         * @param {string} type - Type label.
         * @returns {{width: number, height: number}} Badge size.
         */
        _measureTypeBadge(context, type) {
            context.save();
            context.font = "10px Arial";
            const width = Math.ceil(context.measureText(String(type || "*")).width) + 10;
            context.restore();

            return {
                width,
                height: 14
            };
        }

        /**
         * Draw a compact type badge.
         *
         * @private
         * @param {CanvasRenderingContext2D} context - Canvas context.
         * @param {string} type - Type label.
         * @param {number} x - Left x coordinate.
         * @param {number} centerY - Vertical center.
         * @returns {void}
         */
        _drawTypeBadge(context, type, x, centerY) {
            const text = String(type || "*");
            const size = this._measureTypeBadge(context, text);
            const y = centerY - size.height / 2;

            context.save();
            context.fillStyle = "#111827";
            context.strokeStyle = "#4b5563";
            context.lineWidth = 1;
            context.beginPath();
            context.rect(x + 0.5, y + 0.5, size.width, size.height);
            context.fill();
            context.stroke();

            context.fillStyle = "#bfdbfe";
            context.font = "10px Arial";
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText(text, x + size.width / 2, centerY + 0.5);
            context.restore();
        }

        /**
         * Draw one output preview button.
         *
         * @private
         * @param {CanvasRenderingContext2D} context - Canvas context.
         * @param {object} button - Preview button descriptor.
         * @returns {void}
         */
        _drawPreviewButton(context, button) {
            context.save();
            context.globalAlpha = 0.95;
            context.fillStyle = "#111827";
            context.strokeStyle = "#93c5fd";
            context.lineWidth = 1;
            context.beginPath();
            context.rect(button.x + 0.5, button.y + 0.5, button.width, button.height);
            context.fill();
            context.stroke();

            context.fillStyle = "#bfdbfe";
            context.font = "10px Arial";
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText("◉", button.x + button.width / 2, button.y + button.height / 2 + 0.5);
            context.restore();
        }

        /**
         * Truncate canvas text to fit a maximum width.
         *
         * @private
         * @param {CanvasRenderingContext2D} context - Canvas context.
         * @param {string} text - Text to truncate.
         * @param {number} maxWidth - Maximum text width.
         * @returns {string} Truncated text.
         */
        _truncateCanvasText(context, text, maxWidth) {
            const value = String(text || "");

            if (context.measureText(value).width <= maxWidth) {
                return value;
            }

            const ellipsis = "…";
            let end = value.length;

            while (end > 0 && context.measureText(value.slice(0, end) + ellipsis).width > maxWidth) {
                end--;
            }

            return end > 0 ? value.slice(0, end) + ellipsis : ellipsis;
        }

        /**
         * Return the preview button under a local node position.
         *
         * @private
         * @param {object} node - LiteGraph node.
         * @param {number[]} localPosition - Pointer position relative to the node.
         * @returns {?object} Preview button descriptor, or null when none was hit.
         */
        _getOutputPreviewButtonAt(node, localPosition) {
            if (!node || !Array.isArray(node._frPreviewButtons) || !localPosition) {
                return null;
            }

            const x = localPosition[0];
            const y = localPosition[1];

            for (const button of node._frPreviewButtons) {
                if (
                    x >= button.x &&
                    x <= button.x + button.width &&
                    y >= button.y &&
                    y <= button.y + button.height
                ) {
                    return button;
                }
            }

            return null;
        }

        /**
         * Request and display a preview for one module output.
         *
         * @private
         * @param {MouseEvent|PointerEvent} event - Original LiteGraph mouse event.
         * @param {object} button - Preview button descriptor.
         * @returns {void}
         */
        _handleOutputPreviewClick(event, button) {
            this._closePreviewPopover();

            if (!this._previewProvider || typeof this._previewProvider.renderNodePreview !== "function") {
                this._showPreviewPopover(event, {
                    ok: false,
                    reason: "preview-provider-unavailable",
                    message: "No preview provider is available.",
                    diagnostics: []
                }, button);
                return;
            }

            const request = {
                editor: this,
                graphConfig: this.getDraftGraphConfig(),
                analysis: this._analysis,
                nodeId: button.nodeId,
                output: button.output,
                outputType: button.outputType
            };

            Promise.resolve()
                .then(() => this._previewProvider.renderNodePreview(request))
                .then((result) => {
                    if (this._destroyed) {
                        return;
                    }

                    this._showPreviewPopover(event, result || {
                        ok: false,
                        reason: "empty-preview-result",
                        message: "The preview provider returned an empty result.",
                        diagnostics: []
                    }, request);
                })
                .catch((error) => {
                    if (this._destroyed) {
                        return;
                    }

                    this._showPreviewPopover(event, {
                        ok: false,
                        reason: "preview-render-threw",
                        message: error && error.message ? error.message : String(error),
                        diagnostics: []
                    }, request);
                });
        }

        /**
         * Show a preview or preview error popover.
         *
         * @private
         * @param {MouseEvent|PointerEvent} event - Original click event.
         * @param {object} result - Structured preview result.
         * @param {object} request - Preview request or button descriptor.
         * @returns {void}
         */
        _showPreviewPopover(event, result, request) {
            this._closePreviewPopover();

            const popover = document.createElement("div");
            popover.className = "fr-module-graph-editor__preview-popover";

            const title = document.createElement("div");
            title.className = "fr-module-graph-editor__preview-title";
            title.textContent = `${request.nodeId}.${request.output}`;
            popover.appendChild(title);

            if (result && result.ok === true && result.canvas) {
                result.canvas.classList.add("fr-module-graph-editor__preview-canvas");
                popover.appendChild(result.canvas);
            } else {
                const error = document.createElement("div");
                error.className = "fr-module-graph-editor__preview-error";
                error.textContent = result && result.message ?
                    result.message :
                    "Preview rendering failed.";
                popover.appendChild(error);
            }

            const closeButton = document.createElement("button");
            closeButton.type = "button";
            closeButton.className = "fr-module-graph-editor__preview-close";
            closeButton.textContent = "×";
            closeButton.addEventListener("click", () => this._closePreviewPopover());
            popover.appendChild(closeButton);

            this.canvasHost.appendChild(popover);

            const hostRect = this.canvasHost.getBoundingClientRect();
            const left = Math.max(8, event.clientX - hostRect.left + 12);
            const top = Math.max(8, event.clientY - hostRect.top + 12);

            popover.style.left = `${left}px`;
            popover.style.top = `${top}px`;

            this._activePreviewPopover = popover;

            this._installPreviewOutsidePointerHandler();
        }

        /**
         * Close the currently open preview popover.
         *
         * @private
         * @returns {void}
         */
        _closePreviewPopover() {
            if (this._activePreviewPopover && this._activePreviewPopover.parentNode) {
                this._activePreviewPopover.parentNode.removeChild(this._activePreviewPopover);
            }

            this._activePreviewPopover = null;

            if (this._previewOutsidePointerHandler) {
                document.removeEventListener("pointerdown", this._previewOutsidePointerHandler, true);
                this._previewOutsidePointerHandler = null;
            }
        }

        /**
         * Install a document-level listener that closes preview popovers on outside clicks.
         *
         * @private
         * @returns {void}
         */
        _installPreviewOutsidePointerHandler() {
            if (this._previewOutsidePointerHandler) {
                return;
            }

            this._previewOutsidePointerHandler = (event) => {
                if (!this._activePreviewPopover) {
                    return;
                }

                if (this._activePreviewPopover.contains(event.target)) {
                    return;
                }

                this._closePreviewPopover();
            };

            document.addEventListener("pointerdown", this._previewOutsidePointerHandler, true);
        }

        /**
         * Synchronize user-edited LiteGraph links into the draft graph config.
         *
         * @private
         * @returns {void}
         */
        _handleLiteGraphConnectionChange() {
            if (this._renderingDraftGraph || !this.graph || !this._draftGraphConfig) {
                return;
            }

            this._closePreviewPopover();

            this._storeDraftGraphConnections();
            this.analyze();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "connection-change"
            });
            this._renderModuleInspector();
        }

        /**
         * Synchronize LiteGraph-originated node removal into the draft graph.
         *
         * @private
         * @param {string} nodeId - Removed LiteGraph node id.
         * @returns {void}
         */
        _handleLiteGraphNodeRemoved(nodeId) {
            if (this._renderingDraftGraph || this._removingNodeFromDraft || !nodeId) {
                return;
            }

            if (nodeId === this._graphOutputNodeId) {
                this._renderDraftGraph();
                return;
            }

            const graphConfig = this._draftGraphConfig;

            if (!graphConfig || !graphConfig.nodes || !graphConfig.nodes[nodeId]) {
                return;
            }

            this._storeDraftGraphLayout();

            delete graphConfig.nodes[nodeId];

            if (graphConfig.editor && graphConfig.editor.nodes) {
                delete graphConfig.editor.nodes[nodeId];
            }

            this._removeReferencesToNode(nodeId);

            if (this._selectedModuleId === nodeId) {
                this._selectedModuleId = null;
            }

            this._renderDraftGraph();
            this.analyze();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "litegraph-remove-module-node",
                nodeId: nodeId
            });
        }

        /**
         * Store current LiteGraph links in graph.nodes[*].inputs and graph.output.
         *
         * @private
         * @returns {void}
         */
        _storeDraftGraphConnections() {
            const graphConfig = this._draftGraphConfig;

            if (!graphConfig.nodes || typeof graphConfig.nodes !== "object" || Array.isArray(graphConfig.nodes)) {
                graphConfig.nodes = {};
            }

            this._storeDraftGraphLayout();

            for (const nodeId of Object.keys(graphConfig.nodes)) {
                const nodeConfig = graphConfig.nodes[nodeId];

                if (!nodeConfig || typeof nodeConfig !== "object") {
                    continue;
                }

                delete nodeConfig.inputs;
            }

            graphConfig.output = null;

            for (const targetNodeId of Object.keys(this._liteNodesById)) {
                const targetNode = this._liteNodesById[targetNodeId];

                if (!targetNode || !Array.isArray(targetNode.inputs)) {
                    continue;
                }

                for (let inputIndex = 0; inputIndex < targetNode.inputs.length; inputIndex++) {
                    const input = targetNode.inputs[inputIndex];

                    if (!input || input.link === undefined || input.link === null) {
                        continue;
                    }

                    const reference = this._getLinkOutputReference(input.link);

                    if (!reference) {
                        continue;
                    }

                    const inputName = input.name;

                    if (targetNodeId === this._graphOutputNodeId) {
                        graphConfig.output = reference;
                        continue;
                    }

                    const nodeConfig = graphConfig.nodes[targetNodeId];

                    if (!nodeConfig) {
                        continue;
                    }

                    if (!nodeConfig.inputs || typeof nodeConfig.inputs !== "object" || Array.isArray(nodeConfig.inputs)) {
                        nodeConfig.inputs = {};
                    }

                    nodeConfig.inputs[inputName] = reference;
                }
            }
        }

        /**
         * Remove graph references that point to a deleted module node.
         *
         * @private
         * @param {string} nodeId - Deleted module node id.
         * @returns {void}
         */
        _removeReferencesToNode(nodeId) {
            const graphConfig = this._draftGraphConfig;
            const nodes = graphConfig.nodes || {};
            const prefix = `${nodeId}.`;

            for (const targetNodeId of Object.keys(nodes)) {
                const nodeConfig = nodes[targetNodeId];

                if (!nodeConfig || !nodeConfig.inputs || typeof nodeConfig.inputs !== "object") {
                    continue;
                }

                for (const inputName of Object.keys(nodeConfig.inputs)) {
                    if (typeof nodeConfig.inputs[inputName] === "string" && nodeConfig.inputs[inputName].startsWith(prefix)) {
                        delete nodeConfig.inputs[inputName];
                    }
                }

                if (!Object.keys(nodeConfig.inputs).length) {
                    delete nodeConfig.inputs;
                }
            }

            if (typeof graphConfig.output === "string" && graphConfig.output.startsWith(prefix)) {
                graphConfig.output = null;
            }
        }

        /**
         * Return the source reference for a LiteGraph link.
         *
         * @private
         * @param {number|string} linkId - LiteGraph link id.
         * @returns {?string} Source reference in nodeId.outputName form.
         */
        _getLinkOutputReference(linkId) {
            const link = this.graph && this.graph.links ? this.graph.links[linkId] : null;

            if (!link) {
                return null;
            }

            const sourceNode = this.graph.getNodeById ?
                this.graph.getNodeById(link.origin_id) :
                null;

            if (!sourceNode || !sourceNode.properties || sourceNode.properties.synthetic) {
                return null;
            }

            const sourceNodeId = sourceNode.properties.moduleNodeId;
            const output = sourceNode.outputs && sourceNode.outputs[link.origin_slot];

            if (!sourceNodeId || !output || !output.name) {
                return null;
            }

            return `${sourceNodeId}.${output.name}`;
        }

        /**
         * Render the Inspector panel header.
         *
         * @private
         * @returns {string} Inspector header HTML.
         */
        _renderInspectorHeaderHtml() {
            return [
                '<div class="fr-module-graph-editor__inspector-header">',
                '<div class="fr-module-graph-editor__section-title">Inspector</div>',
                '<button type="button" class="fr-module-graph-editor__inspector-toggle" title="Collapse inspector panel">›</button>',
                '</div>'
            ].join("");
        }

        /**
         * Bind the Inspector collapse/expand toggle after Inspector HTML is re-rendered.
         *
         * @private
         * @returns {void}
         */
        _bindInspectorToggle() {
            this.inspectorToggle = this.inspector ?
                this.inspector.querySelector(".fr-module-graph-editor__inspector-toggle") :
                null;

            if (!this.inspectorToggle) {
                return;
            }

            this.inspectorToggle.textContent = this._inspectorPanelCollapsed ? "‹" : "›";
            this.inspectorToggle.title = this._inspectorPanelCollapsed ? "Expand inspector panel" : "Collapse inspector panel";
            this.inspectorToggle.addEventListener("click", () => {
                this._setInspectorPanelCollapsed(!this._inspectorPanelCollapsed);
            });
        }

        /**
         * Render the diagnostics panel.
         *
         * @private
         * @returns {void}
         */
        _renderDiagnostics() {
            const target = this.inspector && this.inspector.querySelector(".fr-module-graph-editor__diagnostics");

            if (!target) {
                return;
            }

            const diagnostics = this._diagnostics;

            if (!diagnostics.length) {
                target.innerHTML = '<div class="fr-module-graph-editor__diagnostic fr-module-graph-editor__diagnostic--ok">No graph diagnostics.</div>';
                return;
            }

            target.innerHTML = diagnostics.map((diagnostic) => {
                const severity = diagnostic.severity;

                return [
                    `<div class="fr-module-graph-editor__diagnostic fr-module-graph-editor__diagnostic--${this._escapeHtml(severity)}" data-node-id="${this._escapeHtml(diagnostic.nodeId || "")}">`,
                    `<div class="fr-module-graph-editor__diagnostic-code">${this._escapeHtml(diagnostic.code || "diagnostic")}</div>`,
                    `<div>${this._escapeHtml(diagnostic.message || "Graph diagnostic.")}</div>`,
                    '</div>'
                ].join("");
            }).join("");

            const items = target.querySelectorAll(".fr-module-graph-editor__diagnostic[data-node-id]");

            for (const item of items) {
                const nodeId = item.getAttribute("data-node-id");

                if (!nodeId) {
                    continue;
                }

                item.addEventListener("click", () => {
                    const node = this._liteNodesById[nodeId];

                    if (node && this.graphCanvas && typeof this.graphCanvas.selectNode === "function") {
                        this._selectedModuleId = nodeId;
                        this.graphCanvas.selectNode(node);
                        this._renderModuleInspector();
                    }
                });
            }
        }

        /**
         * Apply diagnostic highlights to LiteGraph nodes.
         *
         * @private
         * @returns {void}
         */
        _applyDiagnosticHighlights() {
            for (const nodeId of Object.keys(this._liteNodesById || {})) {
                const node = this._liteNodesById[nodeId];

                if (!node) {
                    continue;
                }

                node.boxcolor = null;
                node.color = null;
            }

            for (const diagnostic of this._diagnostics) {
                const nodeId = diagnostic && diagnostic.nodeId;

                if (!nodeId || !this._liteNodesById[nodeId]) {
                    continue;
                }

                const node = this._liteNodesById[nodeId];

                if (diagnostic.severity === "error") {
                    node.boxcolor = "#ef4444";
                    node.color = "#3b1515";
                } else if (diagnostic.severity === "warning" && node.boxcolor !== "#ef4444") {
                    node.boxcolor = "#f59e0b";
                    node.color = "#33240d";
                }
            }

            if (this.graphCanvas && typeof this.graphCanvas.draw === "function") {
                this.graphCanvas.draw(true, true);
            }
        }

        /**
         * Return the owner object passed to ShaderModuleGraphAnalyzer.
         *
         * @private
         * @returns {object} Analysis owner.
         */
        _getAnalysisOwner() {
            if (typeof this._analysisOwner === "function") {
                const owner = this._analysisOwner();

                if (owner) {
                    return owner;
                }
            } else if (this._analysisOwner) {
                return this._analysisOwner;
            }

            return {
                id: "module_graph_editor",
                uid: "module_graph_editor",
                constructor: {
                    type: () => "modular"
                }
            };
        }

        /**
         * Format a diagnostic path for display.
         *
         * @private
         * @param {Array<string|number>} path - Diagnostic path.
         * @returns {string} Formatted path.
         */
        _formatDiagnosticPath(path) {
            return path.map((part) => {
                return typeof part === "number" ? `[${part}]` : String(part);
            }).join(".");
        }

        /**
         * Render parameter editors for the selected module node.
         *
         * @private
         * @param {typeof OpenSeadragon.FlexRenderer.ShaderModule} ModuleClass - Registered module class.
         * @param {object} moduleConfig - Module config.
         * @returns {string} Parameters Inspector HTML.
         */
        _renderParamsInspectorHtml(ModuleClass, moduleConfig) {
            const paramSchemas = ModuleClass.paramSchemas();

            const params = moduleConfig.params || {};

            const rows = [];

            for (const paramName in paramSchemas) {
                const paramSchema = paramSchemas[paramName] || {};
                const rawValue = params[paramName];

                rows.push(this._renderParamEditorHtml(paramName, paramSchema, rawValue));
            }

            if (rows.length === 0) {
                return "";
            }

            return [
                '<div class="fr-module-graph-editor__inspector-group fr-module-graph-editor__inspector-group--params">',
                '<div class="fr-module-graph-editor__inspector-subtitle">Parameters</div>',
                rows.join(""),
                '</div>'
            ].join("");
        }

        /**
         * Render one parameter editor.
         *
         * @private
         * @param {string} paramName - Module parameter name.
         * @param {ParamSchema} paramSchema - Module parameter schema.
         * @param {*} rawValue - Raw parameter value.
         * @returns {string} Parameter editor HTML.
         */
        _renderParamEditorHtml(paramName, paramSchema, rawValue) {
            const title = paramSchema.title || paramName;
            const description = paramSchema.description;
            const type = paramSchema.type;

            switch (type) {
                case "boolean": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : false;
                    const value = typeof rawValue === "boolean" ? rawValue : defaultValue;

                    return [
                        `<fieldset class="fr-module-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="boolean">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-module-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            '<label class="fr-module-graph-editor__param-row">',
                                `<span>${this._escapeHtml(paramName)}</span>`,
                                `<input class="fr-module-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" type="checkbox" ${value ? 'checked' : ''}>`,
                            '</label>',
                        `</fieldset>`,
                    ].join("");
                }

                case "integer": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : 0;
                    const value = Number.isInteger(rawValue) ? rawValue : defaultValue;

                    return [
                        `<fieldset class="fr-module-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="integer">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-module-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            '<label class="fr-module-graph-editor__param-row">',
                                `<span>${this._escapeHtml(paramName)}</span>`,
                                `<input class="fr-module-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" type="number" step="1" value="${value}">`,
                            '</label>',
                        `</fieldset>`,
                    ].join("");
                }

                case "number": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : 0;
                    const value = Number.isFinite(rawValue) ? rawValue : defaultValue;

                    return [
                        `<fieldset class="fr-module-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="number">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-module-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            '<label class="fr-module-graph-editor__param-row">',
                                `<span>${this._escapeHtml(paramName)}</span>`,
                                `<input class="fr-module-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" type="number" value="${value}">`,
                            '</label>',
                        `</fieldset>`,
                    ].join("");
                }

                case "string": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : "";
                    const value = Number.isFinite(rawValue) ? rawValue : defaultValue;

                    return [
                        `<fieldset class="fr-module-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="string">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-module-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            '<label class="fr-module-graph-editor__param-row">',
                                `<span>${this._escapeHtml(paramName)}</span>`,
                                `<input class="fr-module-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" type="text" value="${value}">`,
                            '</label>',
                        `</fieldset>`,
                    ].join("");
                }

                case "array": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : [];
                    const value = Array.isArray(rawValue) ? rawValue : defaultValue;

                    const itemSchema = paramSchema.itemSchema;

                    return [
                        `<fieldset class="fr-module-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="array">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-module-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            `<div class="fr-module-graph-editor__param-array">`,
                                value.map((rawItemValue, index) => this._renderArrayParamItemEditorHtml(paramName, itemSchema, rawItemValue, index)).join(""),
                            `</div>`,
                            `<button type="button" class="fr-module-graph-editor__param-array-item-add" data-param-name="${this._escapeHtml(paramName)}">Add item</button>`,
                        `</fieldset>`,
                    ].join("");
                }
            }

            return "";
        }

        /**
         * Render one array parameter item editor.
         *
         * @private
         * @param {string} paramName - Module array parameter name.
         * @param {ArrayParamItemSchema} itemSchema - Module array parameter item schema.
         * @param {*} rawItemValue - Raw array parameter item value.
         * @param {number} index - Index within an array parameter.
         * @returns {string} Array parameter item editor HTML.
         */
        _renderArrayParamItemEditorHtml(paramName, itemSchema, rawItemValue, index) {
            const type = itemSchema.type;

            switch (type) {
                case "boolean": {
                    const defaultValue = itemSchema.default !== undefined ? itemSchema.default : false;
                    const value = typeof rawItemValue === "boolean" ? rawItemValue : defaultValue;

                    return [
                        '<label class="fr-module-graph-editor__param-row">',
                            `<span>${this._escapeHtml(paramName)}[${index}]</span>`,
                            `<input class="fr-module-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" type="checkbox" ${value ? 'checked' : ''}>`,
                            `<button type="button" class="fr-module-graph-editor__param-row-remove" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" title="Remove item">×</button>`,
                        '</label>',
                    ].join("");
                }

                case "integer": {
                    const defaultValue = itemSchema.default !== undefined ? itemSchema.default : 0;
                    const value = Number.isInteger(rawItemValue) ? rawItemValue : defaultValue;

                    return [
                        '<label class="fr-module-graph-editor__param-row">',
                            `<span>${this._escapeHtml(paramName)}[${index}]</span>`,
                            `<input class="fr-module-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" type="number" step="1" value="${value}">`,
                            `<button type="button" class="fr-module-graph-editor__param-row-remove" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" title="Remove item">×</button>`,
                        '</label>',
                    ].join("");
                }

                case "number": {
                    const defaultValue = itemSchema.default !== undefined ? itemSchema.default : 0;
                    const value = Number.isFinite(rawItemValue) ? rawItemValue : defaultValue;

                    return [
                        '<label class="fr-module-graph-editor__param-row">',
                            `<span>${this._escapeHtml(paramName)}[${index}]</span>`,
                            `<input class="fr-module-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" type="number" value="${value}">`,
                            `<button type="button" class="fr-module-graph-editor__param-row-remove" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" title="Remove item">×</button>`,
                        '</label>',
                    ].join("");
                }

                case "string": {
                    const defaultValue = itemSchema.default !== undefined ? itemSchema.default : "";
                    const value = Number.isFinite(rawItemValue) ? rawItemValue : defaultValue;

                    return [
                        '<label class="fr-module-graph-editor__param-row">',
                            `<span>${this._escapeHtml(paramName)}[${index}]</span>`,
                            `<input class="fr-module-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" type="text" value="${value}">`,
                            `<button type="button" class="fr-module-graph-editor__param-row-remove" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" title="Remove item">×</button>`,
                        '</label>',
                    ].join("");
                }
            }

            return "";
        }

        /**
         * Render selected-node control editing markup.
         *
         * @private
         * @param {string} nodeId - Module node id.
         * @param {object} nodeConfig - Module node config.
         * @param {?Function} ModuleClass - Module class.
         * @returns {string} Control editor HTML.
         */
        _renderControlInspectorHtml(nodeId, nodeConfig, ModuleClass) {
            const controls = ModuleClass && ModuleClass.defaultControls ? ModuleClass.defaultControlConfigs : {};
            const controlNames = Object.keys(controls).filter((controlName) => {
                return controls[controlName] && controls[controlName] !== false;
            });

            if (!controlNames.length) {
                return [
                    '<div class="fr-module-graph-editor__section-title">Controls</div>',
                    '<div class="fr-module-graph-editor__empty-state">This module declares no editable controls.</div>'
                ].join("");
            }

            return [
                '<div class="fr-module-graph-editor__section-title">Controls</div>',
                ...controlNames.map((controlName) => {
                    const controlDefinition = controls[controlName];
                    const params = this._getStoredControlParams(nodeConfig, controlName, controlDefinition);
                    const type = params.type || (controlDefinition.default && controlDefinition.default.type) || "";
                    const compatibleTypes = this._getCompatibleControlTypes(controlDefinition);
                    const commonFields = ["title", "default", "min", "max", "step", "interactive", "options"];

                    return [
                        `<fieldset class="fr-module-graph-editor__control" data-control-name="${this._escapeHtml(controlName)}">`,
                        `<legend>${this._escapeHtml(controlName)}</legend>`,
                        '<label class="fr-module-graph-editor__control-row">',
                        '<span>Type</span>',
                        `<select class="fr-module-graph-editor__control-type" data-control-field="type">${compatibleTypes.map((descriptor) => {
                            const selected = descriptor.type === type ? "selected" : "";

                            return `<option value="${this._escapeHtml(descriptor.type)}" ${selected}>${this._escapeHtml(descriptor.type)} (${this._escapeHtml(descriptor.glType)})</option>`;
                        }).join("")}</select>`,
                        '</label>',
                        ...commonFields
                            .filter((fieldName) => this._shouldShowControlField(params, fieldName))
                            .map((fieldName) => this._renderControlFieldHtml(fieldName, params[fieldName])),
                        '</fieldset>'
                    ].join("");
                })
            ].join("");
        }

        /**
         * Render one common control parameter field.
         *
         * @private
         * @param {string} fieldName - Control parameter name.
         * @param {*} value - Current control parameter value.
         * @returns {string} Field HTML.
         */
        _renderControlFieldHtml(fieldName, value) {
            if (fieldName === "interactive") {
                const checked = value !== false ? "checked" : "";

                return [
                    '<label class="fr-module-graph-editor__control-row">',
                    '<span>interactive</span>',
                    `<input class="fr-module-graph-editor__control-field" data-control-field="interactive" type="checkbox" ${checked}>`,
                    '</label>'
                ].join("");
            }

            if (fieldName === "options") {
                const text = value === undefined ? "" : JSON.stringify(value, null, 2);

                return [
                    '<label class="fr-module-graph-editor__control-row fr-module-graph-editor__control-row--stacked">',
                    '<span>options</span>',
                    `<textarea class="fr-module-graph-editor__control-field" data-control-field="options" spellcheck="false">${this._escapeHtml(text)}</textarea>`,
                    '</label>'
                ].join("");
            }

            const inputType = fieldName === "min" || fieldName === "max" || fieldName === "step" ? "number" : "text";
            const valueText = value === undefined ? "" : String(value);

            return [
                '<label class="fr-module-graph-editor__control-row">',
                `<span>${this._escapeHtml(fieldName)}</span>`,
                `<input class="fr-module-graph-editor__control-field" data-control-field="${this._escapeHtml(fieldName)}" type="${inputType}" value="${this._escapeHtml(valueText)}">`,
                '</label>'
            ].join("");
        }

        /**
         * Bind selected-node control editor events.
         *
         * @private
         * @param {string} nodeId - Selected module node id.
         * @returns {void}
         */
        _bindControlInspectorEvents(nodeId) {
            const controls = this.inspector.querySelectorAll(".fr-module-graph-editor__control");

            for (const control of controls) {
                const controlName = control.getAttribute("data-control-name");

                const typeSelect = control.querySelector(".fr-module-graph-editor__control-type");
                if (typeSelect) {
                    typeSelect.addEventListener("change", () => {
                        this._setControlTypeFromInspector(nodeId, controlName, typeSelect.value);
                    });
                }

                const fields = control.querySelectorAll(".fr-module-graph-editor__control-field");
                for (const field of fields) {
                    field.addEventListener("change", () => {
                        const fieldName = field.getAttribute("data-control-field");
                        const value = this._readControlFieldValue(field, fieldName);

                        this.setModuleControlParams(nodeId, controlName, {
                            [fieldName]: value
                        });
                    });
                }
            }
        }

        /**
         * Bind selected-node source-channel editor events.
         *
         * @private
         * @param {string} nodeId - Selected module node id.
         * @returns {void}
         */
        _bindSourceChannelInspectorEvents(nodeId) {
            const fields = this.inspector.querySelectorAll(".fr-module-graph-editor__param-input");

            for (const field of fields) {
                field.addEventListener("change", () => {
                    const paramName = field.getAttribute("data-param-name");
                    const index = Number(field.getAttribute("data-param-array-item-index"));

                    this._setSourceChannelParamFromInspector(nodeId, paramName, index, field.value);
                });
            }

            const addButtons = this.inspector.querySelectorAll(".fr-module-graph-editor__param-array-item-add");

            for (const button of addButtons) {
                button.addEventListener("click", () => {
                    const paramName = button.getAttribute("data-param-name");

                    this._appendSourceChannelParamFromInspector(nodeId, paramName);
                });
            }

            const removeButtons = this.inspector.querySelectorAll(".fr-module-graph-editor__param-row-remove");

            for (const button of removeButtons) {
                button.addEventListener("click", () => {
                    const paramName = button.getAttribute("data-param-name");
                    const index = Number(button.getAttribute("data-param-array-item-index"));

                    this._removeSourceChannelParamFromInspector(nodeId, paramName, index);
                });
            }
        }

        /**
         * Update one source-channel param from an Inspector field.
         *
         * @private
         * @param {string} nodeId - Selected module node id.
         * @param {string} paramName - Module param name.
         * @param {number} index - Channel index position for list params.
         * @param {*} value - Field value.
         * @returns {void}
         */
        _setSourceChannelParamFromInspector(nodeId, paramName, index, value) {
            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];

            if (!nodeConfig || !paramName) {
                return;
            }

            if (!nodeConfig.params || typeof nodeConfig.params !== "object" || Array.isArray(nodeConfig.params)) {
                nodeConfig.params = {};
            }

            const channelIndex = this._parseSourceChannelIndex(value);

            if (Array.isArray(nodeConfig.params[paramName])) {
                const values = nodeConfig.params[paramName].slice();
                values[index] = channelIndex;
                nodeConfig.params[paramName] = values;
            } else {
                nodeConfig.params[paramName] = channelIndex;
            }

            this._commitSourceChannelInspectorChange(nodeId, "source-channel-change");
        }

        /**
         * Append one channel index to a list-valued source-channel param.
         *
         * @private
         * @param {string} nodeId - Selected module node id.
         * @param {string} paramName - Module param name.
         * @returns {void}
         */
        _appendSourceChannelParamFromInspector(nodeId, paramName) {
            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];

            if (!nodeConfig || !paramName) {
                return;
            }

            if (!nodeConfig.params || typeof nodeConfig.params !== "object" || Array.isArray(nodeConfig.params)) {
                nodeConfig.params = {};
            }

            const values = Array.isArray(nodeConfig.params[paramName]) ?
                nodeConfig.params[paramName].slice() :
                [this._parseSourceChannelIndex(nodeConfig.params[paramName])];

            values.push(values.length ? values[values.length - 1] : 0);
            nodeConfig.params[paramName] = values;

            this._commitSourceChannelInspectorChange(nodeId, "source-channel-add");
        }

        /**
         * Remove one channel index from a list-valued source-channel param.
         *
         * @private
         * @param {string} nodeId - Selected module node id.
         * @param {string} paramName - Module param name.
         * @param {number} index - Index to remove.
         * @returns {void}
         */
        _removeSourceChannelParamFromInspector(nodeId, paramName, index) {
            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];

            if (!nodeConfig || !paramName || !Array.isArray(nodeConfig.params && nodeConfig.params[paramName])) {
                return;
            }

            const values = nodeConfig.params[paramName].slice();

            if (values.length <= 1) {
                return;
            }

            values.splice(index, 1);
            nodeConfig.params[paramName] = values;

            this._commitSourceChannelInspectorChange(nodeId, "source-channel-remove");
        }

        /**
         * Parse a source-channel index from user input.
         *
         * @private
         * @param {*} value - User-provided value.
         * @returns {number} Non-negative integer channel index.
         */
        _parseSourceChannelIndex(value) {
            const parsed = Number(value);

            if (!Number.isFinite(parsed)) {
                return 0;
            }

            return Math.max(0, Math.floor(parsed));
        }

        /**
         * Commit a source-channel Inspector change into the draft graph.
         *
         * Scalar channelIndex changes do not rebuild LiteGraph because the node
         * ports do not change. List add/remove changes may alter output type, so
         * those rebuild the graph while preserving the selected node id.
         *
         * @private
         * @param {string} nodeId - Changed node id.
         * @param {string} reason - Draft change reason.
         * @returns {void}
         */
        _commitSourceChannelInspectorChange(nodeId, reason) {
            const shouldRebuildGraph =
                reason === "source-channel-add" ||
                reason === "source-channel-remove";

            this._selectedModuleId = nodeId;
            this.analyze();

            if (shouldRebuildGraph) {
                this._renderDraftGraph();

                if (this._liteNodesById[nodeId] && this.graphCanvas && typeof this.graphCanvas.selectNode === "function") {
                    this._selectedModuleId = nodeId;
                    this.graphCanvas.selectNode(this._liteNodesById[nodeId]);
                }
            } else {
                this._renderModuleInspector();

                if (this.graphCanvas && typeof this.graphCanvas.draw === "function") {
                    this.graphCanvas.draw(true, true);
                }
            }

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: reason || "source-channel-change",
                nodeId: nodeId
            });

            this.raiseEvent("selection-change", {
                nodeId: nodeId,
                nodeConfig: this._cloneGraphConfig(
                    this._draftGraphConfig.nodes && this._draftGraphConfig.nodes[nodeId] ?
                        this._draftGraphConfig.nodes[nodeId] :
                        {}
                )
            });
        }

        /**
         * Change a module-local control type from the inspector.
         *
         * @private
         * @param {string} nodeId - Module node id.
         * @param {string} controlName - Module control name.
         * @param {string} type - Selected UI control type.
         * @returns {void}
         */
        _setControlTypeFromInspector(nodeId, controlName, type) {
            const descriptor = $.FlexRenderer.UIControls.describeType(type);

            if (!descriptor) {
                return;
            }

            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];
            const ModuleClass = nodeConfig ? this._getModuleClass(nodeConfig.type) : null;
            const controlDefinition = this._getModuleControlDefinition(ModuleClass, controlName);
            const current = nodeConfig ? this._getStoredControlParams(nodeConfig, controlName, controlDefinition) : {};
            const next = $.extend(true, {}, descriptor.defaults || {}, current, {
                type: type
            });

            this.setModuleControlParams(nodeId, controlName, next);
        }

        /**
         * Return one module control definition.
         *
         * @private
         * @param {?Function} ModuleClass - Module class.
         * @param {string} controlName - Control name.
         * @returns {?object} Control definition.
         */
        _getModuleControlDefinition(ModuleClass, controlName) {
            const controls = ModuleClass && ModuleClass.defaultControls;

            return controls && controls[controlName] && controls[controlName] !== false ?
                controls[controlName] :
                null;
        }

        /**
         * Return stored params for one module-local control as an object.
         *
         * @private
         * @param {object} nodeConfig - Module node config.
         * @param {string} controlName - Control name.
         * @param {object} controlDefinition - Module control definition.
         * @returns {object} Control params object.
         */
        _getStoredControlParams(nodeConfig, controlName, controlDefinition) {
            const params = nodeConfig.params || {};
            const stored = params[controlName];
            const defaults = controlDefinition && controlDefinition.default && typeof controlDefinition.default === "object" ?
                controlDefinition.default :
                {};

            if (stored && typeof stored === "object" && !Array.isArray(stored)) {
                return $.extend(true, {}, defaults, stored);
            }

            if (stored !== undefined) {
                return $.extend(true, {}, defaults, {
                    default: stored
                });
            }

            return $.extend(true, {}, defaults);
        }

        /**
         * Return UI control descriptors compatible with a module control definition.
         *
         * @private
         * @param {object} controlDefinition - Module control definition.
         * @returns {object[]} Compatible UI control descriptors.
         */
        _getCompatibleControlTypes(controlDefinition) {
            if (!$.FlexRenderer.UIControls || typeof $.FlexRenderer.UIControls.describeTypes !== "function") {
                return [];
            }

            const descriptors = $.FlexRenderer.UIControls.describeTypes();

            if (!controlDefinition || typeof controlDefinition.accepts !== "function") {
                return descriptors;
            }

            return descriptors.filter((descriptor) => {
                try {
                    return controlDefinition.accepts(descriptor.glType, descriptor);
                } catch (e) {
                    return false;
                }
            });
        }

        /**
         * Return whether a common control field should be displayed.
         *
         * @private
         * @param {object} params - Current control params.
         * @param {string} fieldName - Field name.
         * @returns {boolean} True when the field should be visible.
         */
        _shouldShowControlField(params, fieldName) {
            return Object.hasOwn(params, fieldName);
        }

        /**
         * Read one control field value from the inspector.
         *
         * @private
         * @param {HTMLElement} field - Input or textarea element.
         * @param {string} fieldName - Control field name.
         * @returns {*} Parsed value.
         */
        _readControlFieldValue(field, fieldName) {
            if (fieldName === "interactive") {
                return !!field.checked;
            }

            if (fieldName === "min" || fieldName === "max" || fieldName === "step") {
                const value = Number(field.value);
                return Number.isFinite(value) ? value : 0;
            }

            if (fieldName === "options") {
                try {
                    return field.value.trim() ? JSON.parse(field.value) : [];
                } catch (e) {
                    return field.value;
                }
            }

            return field.value;
        }

        /**
         * Return a registered module class by type.
         *
         * @private
         * @param {string} type - Module type.
         * @returns {typeof OpenSeadragon.FlexRenderer.ShaderModule | null} Module class, if registered.
         */
        _getModuleClass(type) {
            if (!type || !this.moduleRegistry) {
                return null;
            }

            if (typeof this.moduleRegistry.get === "function") {
                return this.moduleRegistry.get(type) || null;
            }

            return null;
        }

        /**
         * Create a unique graph node id from a module type.
         *
         * @private
         * @param {string} moduleType - Registered ShaderModule type.
         * @returns {string} Unique node id.
         */
        _createUniqueNodeId(moduleType) {
            const graphConfig = this._draftGraphConfig || {};
            const nodes = graphConfig.nodes || {};
            let base = String(moduleType || "module").replace(/[^0-9a-zA-Z_]/g, "_");
            base = base.replace(/_+/g, "_").replace(/^_+/, "");

            if (!base) {
                base = "module";
            }

            let index = 1;
            let nodeId = `${base}_${index}`;

            while (nodes[nodeId]) {
                index++;
                nodeId = `${base}_${index}`;
            }

            return nodeId;
        }

        /**
         * Return saved or fallback node position.
         *
         * @private
         * @param {object|undefined} layout - Saved node layout.
         * @param {number} index - Fallback node index.
         * @returns {{x: number, y: number}} Position.
         */
        _getNodePosition(layout, index) {
            if (layout && Number.isFinite(layout.x) && Number.isFinite(layout.y)) {
                return {
                    x: layout.x,
                    y: layout.y
                };
            }

            return {
                x: 80 + (index % 3) * 320,
                y: 80 + Math.floor(index / 3) * 160
            };
        }

        /**
         * Return the initial position for a newly added node.
         *
         * @private
         * @param {object} options - Add options.
         * @param {number} [options.x] - Explicit graph-space x position.
         * @param {number} [options.y] - Explicit graph-space y position.
         * @returns {{x: number, y: number}} Initial position.
         */
        _getNewNodePosition(options = {}) {
            if (Number.isFinite(options.x) && Number.isFinite(options.y)) {
                return {
                    x: options.x,
                    y: options.y
                };
            }

            const canvas = this.canvas;
            const ds = this.graphCanvas && this.graphCanvas.ds;

            if (canvas && ds && Array.isArray(ds.offset) && Number.isFinite(ds.scale) && ds.scale !== 0) {
                return {
                    x: Math.round((canvas.width * 0.5 - ds.offset[0]) / ds.scale),
                    y: Math.round((canvas.height * 0.5 - ds.offset[1]) / ds.scale)
                };
            }

            const count = this._draftGraphConfig && this._draftGraphConfig.modules ?
                Object.keys(this._draftGraphConfig.modules).length :
                0;

            return this._getNodePosition(undefined, count);
        }

        /**
         * Return the display title for a module node.
         *
         * @private
         * @param {string} nodeId - Module node id.
         * @param {object} nodeConfig - Module node config.
         * @param {object|undefined} layout - Saved node layout.
         * @returns {string} Node title.
         */
        _getNodeDisplayTitle(nodeId, nodeConfig, layout) {
            const label = layout && typeof layout.label === "string" ? layout.label : null;

            if (label) {
                return label;
            }

            const ModuleClass = this._getModuleClass(nodeConfig.type);

            if (ModuleClass && typeof ModuleClass.name === "function") {
                return ModuleClass.name();
            }

            return nodeConfig.type || nodeId;
        }

        /**
         * Return the editor label saved for a node.
         *
         * @private
         * @param {string} nodeId - Module node id.
         * @returns {?string} Saved label.
         */
        _getEditorNodeLabel(nodeId) {
            const editor = this._draftGraphConfig && this._draftGraphConfig.editor;
            const nodes = editor && editor.modules;
            const node = nodes && nodes[nodeId];

            return node && typeof node.label === "string" ? node.label : null;
        }

        /**
         * Return the slot index with the given name.
         *
         * @private
         * @param {object[]|undefined} slots - LiteGraph slot list.
         * @param {string} name - Slot name.
         * @returns {number} Slot index, or -1 when absent.
         */
        _findSlotIndex(slots, name) {
            if (!Array.isArray(slots)) {
                return -1;
            }

            return slots.findIndex(slot => slot && slot.name === name);
        }

        /**
         * Clone a graph config for draft-state isolation.
         *
         * @private
         * @param {object} graphConfig - Graph config to clone.
         * @returns {object} Cloned graph config.
         */
        _cloneGraphConfig(graphConfig) {
            return $.extend(true, {}, graphConfig || {});
        }

        /**
         * Throw when the editor is no longer usable.
         *
         * @private
         * @returns {void}
         * @throws {Error} Thrown when destroy has already completed.
         */
        _assertNotDestroyed() {
            if (this._destroyed) {
                throw new Error("ShaderModuleGraphEditor has been destroyed.");
            }
        }

        /**
         * Escape text before inserting it into generated editor markup.
         *
         * @private
         * @param {*} value - Text-like value.
         * @returns {string} Escaped text.
         */
        _escapeHtml(value) {
            return String((value === undefined || value === null) ? "" : value)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#39;");
        }

        /**
         * Install minimal default editor styles once per page.
         *
         * @private
         * @returns {void}
         */
        _ensureDefaultStyles() {
            const styleId = "fr-module-graph-editor-default-styles";

            if (document.getElementById(styleId)) {
                return;
            }

            const style = document.createElement("style");
            style.id = styleId;
            style.textContent = `
.fr-module-graph-editor {
    display: grid;
    grid-template-columns: 220px 0 minmax(300px, 1fr) 0 280px;
    min-height: 360px;
    border: 1px solid #333;
    background: #1f1f1f;
    color: #e8e8e8;
    font: 12px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    overflow: hidden;
}

.fr-module-graph-editor__palette,
.fr-module-graph-editor__inspector {
    min-width: 0;
    padding: 10px;
    background: #252525;
    overflow: auto;
}

.fr-module-graph-editor__palette {
    grid-column: 1;
    transition: transform 160ms ease, opacity 160ms ease;
    z-index: 2;
}

.fr-module-graph-editor__palette-rail {
    grid-column: 2;
    align-self: stretch;
    width: 28px;
    padding: 0;
    border: 0;
    border-right: 1px solid #333;
    background: #202020;
    color: #d1d5db;
    font-size: 11px;
    writing-mode: sideways-rl;
    cursor: pointer;
    opacity: 0;
    pointer-events: none;
}

.fr-module-graph-editor__canvas-host {
    grid-column: 3;
}

.fr-module-graph-editor__inspector-rail {
    grid-column: 4;
}

.fr-module-graph-editor__inspector {
    grid-column: 5;
}

.fr-module-graph-editor__palette-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
}

.fr-module-graph-editor__palette-header .fr-module-graph-editor__section-title {
    margin-bottom: 0;
}

.fr-module-graph-editor__palette-toggle {
    width: 24px;
    height: 22px;
    padding: 0;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
    cursor: pointer;
}

.fr-module-graph-editor__palette-toggle:hover,
.fr-module-graph-editor__palette-rail:hover {
    background: #2a2a2a;
}

.fr-module-graph-editor--modules-collapsed {
    grid-template-columns: 0 28px minmax(300px, 1fr) 0 280px;
}

.fr-module-graph-editor--modules-collapsed .fr-module-graph-editor__palette {
    transform: translateX(-100%);
    opacity: 0;
    pointer-events: none;
}

.fr-module-graph-editor--modules-collapsed .fr-module-graph-editor__palette-rail {
    opacity: 1;
    pointer-events: auto;
}

.fr-module-graph-editor__inspector-rail {
    grid-column: 4;
    align-self: stretch;
    width: 28px;
    padding: 0;
    border: 0;
    border-left: 1px solid #333;
    background: #202020;
    color: #d1d5db;
    font-size: 11px;
    writing-mode: sideways-lr;
    cursor: pointer;
    opacity: 0;
    pointer-events: none;
}

.fr-module-graph-editor__inspector-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
}

.fr-module-graph-editor__inspector-header .fr-module-graph-editor__section-title {
    margin-bottom: 0;
}

.fr-module-graph-editor__inspector-toggle {
    width: 24px;
    height: 22px;
    padding: 0;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
    cursor: pointer;
}

.fr-module-graph-editor__inspector-toggle:hover,
.fr-module-graph-editor__inspector-rail:hover {
    background: #2a2a2a;
}

.fr-module-graph-editor__palette {
    border-right: 1px solid #333;
}

.fr-module-graph-editor__inspector {
    border-left: 1px solid #333;
    transition: transform 160ms ease, opacity 160ms ease;
    z-index: 2;
}

.fr-module-graph-editor--inspector-collapsed {
    grid-template-columns: 220px 0 minmax(300px, 1fr) 28px 0;
}

.fr-module-graph-editor--inspector-collapsed .fr-module-graph-editor__inspector {
    transform: translateX(100%);
    opacity: 0;
    pointer-events: none;
}

.fr-module-graph-editor--inspector-collapsed .fr-module-graph-editor__inspector-rail {
    opacity: 1;
    pointer-events: auto;
}

.fr-module-graph-editor--modules-collapsed.fr-module-graph-editor--inspector-collapsed {
    grid-template-columns: 0 28px minmax(300px, 1fr) 28px 0;
}

.fr-module-graph-editor__canvas-host {
    position: relative;
    min-width: 0;
    min-height: 0;
    background: #161616;
}

.fr-module-graph-editor__canvas {
    display: block;
}

.fr-module-graph-editor__section-title {
    margin: 0 0 8px;
    font-weight: 600;
    color: #fff;
}

.fr-module-graph-editor__palette-search {
    box-sizing: border-box;
    width: 100%;
    margin-bottom: 8px;
    padding: 5px 7px;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
}

.fr-module-graph-editor__empty-state {
    color: #aaa;
}

.fr-module-graph-editor__diagnostics {
    margin-top: 12px;
}


.fr-module-graph-editor__module-list {
    display: grid;
    gap: 6px;
}

.fr-module-graph-editor__module-item {
    display: grid;
    gap: 2px;
    width: 100%;
    padding: 6px 7px;
    border: 1px solid #444;
    border-radius: 3px;
    background: #1b1b1b;
    color: #eee;
    text-align: left;
}

.fr-module-graph-editor__module-item {
    cursor: pointer;
}

.fr-module-graph-editor__module-item:hover {
    background: #222;
    border-color: #666;
}

.fr-module-graph-editor__module-name {
    font-weight: 600;
}

.fr-module-graph-editor__module-type {
    color: #aaa;
    font-size: 11px;
}

.fr-module-graph-editor__field {
    display: grid;
    gap: 3px;
    margin-bottom: 10px;
}

.fr-module-graph-editor__field label {
    color: #aaa;
    font-size: 11px;
    text-transform: uppercase;
}

.fr-module-graph-editor__field code {
    overflow-wrap: anywhere;
}

.fr-module-graph-editor__description {
    color: #ccc;
}

.fr-module-graph-editor__label-input {
    box-sizing: border-box;
    width: 100%;
    padding: 5px 7px;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
}

.fr-module-graph-editor__danger-button {
    width: 100%;
    margin: 4px 0 10px;
    padding: 6px 8px;
    border: 1px solid #7f1d1d;
    background: #3f1212;
    color: #fecaca;
    cursor: pointer;
}

.fr-module-graph-editor__danger-button:hover {
    background: #551818;
}

.fr-module-graph-editor__control {
    margin: 0 0 12px;
    padding: 8px;
    border: 1px solid #3f3f3f;
}

.fr-module-graph-editor__control legend {
    padding: 0 4px;
    color: #fff;
    font-weight: 600;
}

.fr-module-graph-editor__control-row {
    display: grid;
    grid-template-columns: 82px minmax(0, 1fr);
    align-items: center;
    gap: 6px;
    margin: 6px 0;
}

.fr-module-graph-editor__control-row--stacked {
    grid-template-columns: 1fr;
}

.fr-module-graph-editor__control-row span {
    color: #aaa;
    font-size: 11px;
}

.fr-module-graph-editor__control-row input,
.fr-module-graph-editor__control-row select,
.fr-module-graph-editor__control-row textarea {
    box-sizing: border-box;
    width: 100%;
    padding: 4px 6px;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
}

.fr-module-graph-editor__control-row textarea {
    min-height: 60px;
    font-family: monospace;
    resize: vertical;
}

.fr-module-graph-editor__diagnostic {
    margin: 6px 0;
    padding: 7px 8px;
    border: 1px solid #444;
    background: #1b1b1b;
    color: #ddd;
}

.fr-module-graph-editor__diagnostic[data-node-id]:not([data-node-id=""]) {
    cursor: pointer;
}

.fr-module-graph-editor__diagnostic--ok {
    border-color: #14532d;
    background: #102016;
    color: #bbf7d0;
}

.fr-module-graph-editor__diagnostic--error {
    border-color: #7f1d1d;
    background: #2b1111;
    color: #fecaca;
}

.fr-module-graph-editor__diagnostic--warning {
    border-color: #78350f;
    background: #2b1f10;
    color: #fed7aa;
}

.fr-module-graph-editor__diagnostic-code {
    margin-bottom: 2px;
    font-weight: 600;
}

.fr-module-graph-editor__diagnostic-path {
    margin-bottom: 2px;
    color: #aaa;
}

.fr-module-graph-editor__preview-popover {
    position: absolute;
    z-index: 20;
    min-width: 180px;
    max-width: 280px;
    padding: 8px;
    border: 1px solid #4b5563;
    background: #111827;
    color: #f9fafb;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
    box-sizing: border-box;
}

.fr-module-graph-editor__preview-title {
    margin: 0 22px 6px 0;
    font-size: 11px;
    color: #bfdbfe;
    word-break: break-word;
}

.fr-module-graph-editor__preview-canvas {
    display: block;
    max-width: 100%;
    height: auto;
    border: 1px solid #374151;
    background: #000;
}

.fr-module-graph-editor__preview-error {
    padding: 6px;
    border: 1px solid #7f1d1d;
    background: #450a0a;
    color: #fecaca;
    font-size: 12px;
    white-space: pre-wrap;
}

.fr-module-graph-editor__preview-close {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 1px solid #4b5563;
    background: #1f2937;
    color: #f9fafb;
    line-height: 16px;
    cursor: pointer;
}

.fr-module-graph-editor__inspector-group--params {
    margin-top: 10px;
}

.fr-module-graph-editor__param {
    margin: 0 0 8px 0;
    padding: 8px;
    border: 1px solid #374151;
}

.fr-module-graph-editor__param legend {
    padding: 0 4px;
    font-size: 12px;
    color: #d1d5db;
}

.fr-module-graph-editor__param-description {
    margin: 0 0 6px 0;
    font-size: 11px;
    color: #9ca3af;
}

.fr-module-graph-editor__param-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 72px 24px;
    align-items: center;
    gap: 6px;
    margin-bottom: 5px;
    font-size: 12px;
}

.fr-module-graph-editor__param-input {
    width: 100%;
    box-sizing: border-box;
}

.fr-module-graph-editor__param-array-item-add,
.fr-module-graph-editor__param-row-remove {
    font-size: 11px;
}
`;
            document.head.appendChild(style);
        }
    };

})(OpenSeadragon);
