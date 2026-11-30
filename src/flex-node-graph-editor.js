(function($) {

    /**
     * Number of editor instances created so far; used for per-instance DOM ids.
     *
     * @private
     * @type {number}
     */
    let _editorInstanceCount = 0;

    /**
     * Construction options for ShaderNodeGraphEditor.
     *
     * @typedef {object} ShaderNodeGraphEditorOptions
     * @property {object} [LiteGraph] - Optional LiteGraph namespace object override.
     * @property {number | string} [width="100%"] - Initial editor width.
     * @property {number | string} [height=480] - Initial editor height.
     * @property {Function} [onDraftChange] - Handler registered for draft-change events.
     * @property {Function} [onSelectionChange] - Handler registered for selection-change events.
     * @property {Function} [onDiagnosticsChange] - Handler registered for diagnostics-change events.
     * @property {Function} [onApplySucceeded] - Handler registered for `apply-succeeded` events.
     * @property {Function} [onApplyFailed] - Handler registered for `apply-failed` events.
     */

    /**
     * Result returned by ShaderNodeGraphEditor#apply.
     *
     * @typedef {object} ShaderNodeGraphEditorApplyResult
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
    $.FlexRenderer.ShaderNodeGraphEditor = class extends $.EventSource {
        /**
         * Create a shader node graph editor.
         *
         * @param {HTMLElement} container - DOM element that receives the editor UI.
         * @param {ShaderNodeGraphEditorOptions} options - Editor options.
         * @throws {TypeError} Thrown when required options are missing or invalid.
         */
        constructor(container, options = {}) {
            super();

            if (!container || container.nodeType !== 1) {
                throw new TypeError("ShaderNodeGraphEditor requires container to be an HTMLElement.");
            }

            /**
             * DOM element that owns the editor UI.
             *
             * @type {HTMLElement}
             */
            this.container = container;

            /**
             * DOM id of the inspector's label input, unique per editor instance.
             *
             * @private
             * @type {string}
             */
            this._labelInputId = `fr-node-graph-editor-label-${++_editorInstanceCount}`;

            /**
             * Node registry used by the palette and graph adapter.
             *
             * @private
             * @type {object}
             */
            this._nodeClassRegistry = $.FlexRenderer.ShaderNodeClassRegistry;

            /**
             * LiteGraph namespace object.
             *
             * @private
             * @type {object}
             */
            this.LiteGraph = options.LiteGraph;

            if (!this.LiteGraph) {
                if (!window.LiteGraph) {
                    throw new TypeError("ShaderNodeGraphEditor requires LiteGraph.");
                }

                this.LiteGraph = window.LiteGraph;
            }

            this.LGraph = this.LiteGraph.LGraph;
            this.LGraphCanvas = this.LiteGraph.LGraphCanvas;
            this.LGraphNode = this.LiteGraph.LGraphNode;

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
            this._sourceGraphConfig = {
                nodes: {},
                output: null,
            };

            /**
             * Mutable draft shader node graph config owned by the editor.
             *
             * @private
             * @type {object}
             */
            this._draftGraphConfig = this._cloneGraphConfig(this._sourceGraphConfig);

            /**
             * Last shader node graph analysis result.
             *
             * @private
             * @type {ShaderNodeGraphAnalysisResult | null}
             */
            this._analysis = null;

            /**
             * Last shader node graph analysis diagnostics.
             *
             * @private
             * @type {DiagnosticBag | null}
             */
            this._diagnostics = null;

            /**
             * ID of selected node, or null when no graph node is selected.
             *
             * @private
             * @type {string | null}
             */
            this._selectedNodeId = null;

            /**
             * LiteGraph nodes keyed by node ID.
             *
             * @private
             * @type {Object<string, object>}
             */
            this._liteNodesById = {};

            /**
             * Internal ID used by the Graph Output node.
             *
             * @private
             * @type {string}
             */
            this._graphOutputNodeId = "__graph_output__";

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
             * Whether the node palette panel is collapsed.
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
            this._configureLiteGraphUi();
            this._renderNodePalette();
            this._renderNodeInspector();
            this._renderDraftGraph();

            this.resize(options.width || "100%", options.height || 480);

            this.analyze();
        }

        /**
         * Return a defensive copy of the current draft graph config.
         *
         * @returns {object} Draft graph config.
         */
        getDraftGraphConfig() {
            this._assertNotDestroyed();

            this._storeDraftGraphLayout();

            return this._cloneGraphConfig(this._draftGraphConfig);
        }

        /**
         * Replace the current draft graph config.
         *
         * @param {object} graphConfig - New draft graph config.
         * @param {object} [options={}] - Draft replacement options.
         * @param {boolean} [options.updateSource=false] - Whether to also replace the reset/apply baseline.
         * @returns {object} Defensive copy of the current draft.
         */
        setDraftGraphConfig(graphConfig, options = {}) {
            this._assertNotDestroyed();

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
         * Add a new node to the draft graph.
         *
         * @param {string} nodeType - Registered ShaderNode type.
         * @param {object} [options={}] - Add options.
         * @param {number} [options.x] - Initial graph-space x position.
         * @param {number} [options.y] - Initial graph-space y position.
         * @param {string} [options.label] - Optional editor display label.
         * @returns {string | null} ID of created node, or null when the node type is unknown.
         */
        addNode(nodeType, options = {}) {
            this._assertNotDestroyed();

            const NodeClass = this._getNodeClass(nodeType);

            if (!NodeClass) {
                $.console.warn(`ShaderNodeGraphEditor.addNode: Unknown node type '${nodeType}'.`);
                return null;
            }

            this._storeDraftGraphLayout();

            const graphConfig = this._draftGraphConfig;

            if (!graphConfig.nodes || typeof graphConfig.nodes !== "object" || Array.isArray(graphConfig.nodes)) {
                graphConfig.nodes = {};
            }

            const nodeId = this._createUniqueNodeId(nodeType);

            graphConfig.nodes[nodeId] = {
                type: nodeType,
                params: NodeClass.defaultParams(),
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

            this._selectedNodeId = nodeId;

            this._renderDraftGraph();

            if (!(Number.isFinite(options.x) && Number.isFinite(options.y))) {
                this._placeNewLiteNode(nodeId);
            }

            this.analyze();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "add-node",
                nodeId: nodeId,
                nodeType: nodeType
            });

            return nodeId;
        }

        /**
         * Remove a node from the draft graph.
         *
         * References from other node inputs and graph.output are removed when
         * they point to the deleted node.
         *
         * @param {string} nodeId - Node ID to remove.
         * @returns {boolean} True when a node was removed.
         */
        removeNode(nodeId) {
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

            if (this._selectedNodeId === nodeId) {
                this._selectedNodeId = null;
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
                reason: "remove-node",
                nodeId: nodeId
            });

            return true;
        }

        /**
         * Set an editor-only display label for a node.
         *
         * The executable node id is not changed. The label is stored in
         * graph.editor.nodes[nodeId].label.
         *
         * @param {string} nodeId - Node id.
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

            graphConfig.editor.nodes[nodeId] = layout;

            const liteNode = this._liteNodesById[nodeId];

            if (liteNode) {
                liteNode.title = this._getNodeDisplayTitle(nodeId, graphConfig.nodes[nodeId], layout);
            }

            this._renderNodeInspector();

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
         * Patch one node-local control config in the draft graph.
         *
         * The config is stored in graph.nodes[nodeId].controls[controlName] as an
         * object, so it can carry both the selected UI control type and common
         * control parameters such as default/min/max/step. Layer params for the
         * same control still take precedence when the layer is built.
         *
         * @param {string} nodeId - Node id.
         * @param {string} controlName - Node control name.
         * @param {object} patch - Control params to merge.
         * @returns {boolean} True when the control config was updated.
         */
        setNodeControlParams(nodeId, controlName, patch) {
            this._assertNotDestroyed();

            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];
            const NodeClass = nodeConfig ? this._getNodeClass(nodeConfig.type) : null;
            const controlDefinition = this._getNodeControlDefinition(NodeClass, controlName);

            if (!nodeConfig || !controlDefinition || !patch || typeof patch !== "object") {
                return false;
            }

            if (!nodeConfig.controls || typeof nodeConfig.controls !== "object" || Array.isArray(nodeConfig.controls)) {
                nodeConfig.controls = {};
            }

            const current = this._getStoredControlParams(nodeConfig, controlName, controlDefinition);
            nodeConfig.controls[controlName] = this._mergeControlParams(current, patch);

            this.analyze();
            this._renderNodeInspector();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "set-node-control-params",
                nodeId: nodeId,
                controlName: controlName
            });

            return true;
        }

        /**
         * Analyze the current draft graph.
         *
         * @returns {ShaderNodeGraphAnalysisResult | null} Analysis result, or null when analysis stopped early.
         */
        analyze() {
            this._assertNotDestroyed();

            const graphConfig = this.getDraftGraphConfig();

            try {
                const { result, diagnostics } = $.FlexRenderer.ShaderNodeGraph.analyzeConfig(graphConfig);

                this._analysis = result;
                this._diagnostics = diagnostics;
            } catch (error) {
                this._analysis = null;
                this._diagnostics = new $.FlexRenderer.DiagnosticBag();

                this._diagnostics.error(
                    "graph-config-analysis-threw",
                    error && error.message ? error.message : String(error),
                    {
                        details: {
                            error: String(error),
                            path: [],
                        },
                    },
                );
            }

            this._renderDiagnostics();
            this._applyDiagnosticHighlights();

            this.raiseEvent("diagnostics-change", {
                analysis: this._analysis,
                diagnostics: this._diagnostics,
                reason: "draft-graph-analysis",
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
         * @returns {ShaderNodeGraphEditorApplyResult} Apply result.
         */
        apply() {
            this._assertNotDestroyed();

            this._storeDraftGraphLayout();

            const analysis = this.analyze();
            const graphConfig = this.getDraftGraphConfig();
            const diagnostics = this._diagnostics;
            const ok = analysis !== null && !diagnostics.hasErrors;
            const changed = JSON.stringify(this._withoutEditorLayout(this._sourceGraphConfig)) !==
                JSON.stringify(this._withoutEditorLayout(graphConfig));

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
            this.raiseEvent("apply-succeeded", result);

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
         * @param {ShaderNodeGraphEditorOptions} options - Editor options.
         * @returns {void}
         */
        _registerOptionHandlers(options) {
            const callbacks = {
                "draft-change": options.onDraftChange,
                "selection-change": options.onSelectionChange,
                "diagnostics-change": options.onDiagnosticsChange,
                "apply-succeeded": options.onApplySucceeded,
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
            this.root.className = "fr-node-graph-editor";

            /**
             * Canvas host element.
             *
             * @private
             * @type {HTMLElement}
             */
            this.canvasHost = document.createElement("div");
            this.canvasHost.className = "fr-node-graph-editor__canvas-host";

            /**
             * LiteGraph canvas element.
             *
             * @private
             * @type {HTMLCanvasElement}
             */
            this.canvas = document.createElement("canvas");
            this.canvas.className = "fr-node-graph-editor__canvas";
            this.canvasHost.appendChild(this.canvas);

            /**
             * Node palette panel.
             *
             * @private
             * @type {HTMLElement}
             */
            this.palette = document.createElement("div");
            this.palette.className = "fr-node-graph-editor__palette";
            this.palette.innerHTML = [
                '<div class="fr-node-graph-editor__palette-header">',
                '<div class="fr-node-graph-editor__section-title">Node Palette</div>',
                '<button type="button" class="fr-node-graph-editor__palette-toggle" title="Collapse node palette panel">‹</button>',
                '</div>',
                '<input class="fr-node-graph-editor__palette-search" type="search" placeholder="Search nodes...">',
                '<div class="fr-node-graph-editor__node-list"></div>'
            ].join("");

            this.paletteSearchInput = this.palette.querySelector(".fr-node-graph-editor__palette-search");
            this.paletteNodeList = this.palette.querySelector(".fr-node-graph-editor__node-list");
            this.paletteToggle = this.palette.querySelector(".fr-node-graph-editor__palette-toggle");

            if (this.paletteSearchInput) {
                this.paletteSearchInput.addEventListener("input", () => this._renderNodePalette());
            }

            if (this.paletteToggle) {
                this.paletteToggle.addEventListener("click", () => {
                    this._setPalettePanelCollapsed(!this._palettePanelCollapsed);
                });
            }

            /**
             * Collapsed node palette toggle rail.
             *
             * @private
             * @type {HTMLElement}
             */
            this.paletteRail = document.createElement("button");
            this.paletteRail.type = "button";
            this.paletteRail.className = "fr-node-graph-editor__palette-rail";
            this.paletteRail.title = "Expand node palette panel";
            this.paletteRail.textContent = "▴ Node Palette ▴";
            this.paletteRail.addEventListener("click", () => {
                this._setPalettePanelCollapsed(false);
            });

            /**
             * Node inspector panel.
             *
             * @private
             * @type {HTMLElement}
             */
            this.inspector = document.createElement("div");
            this.inspector.className = "fr-node-graph-editor__inspector";
            this.inspector.innerHTML = [
                '<div class="fr-node-graph-editor__inspector-header">',
                '<div class="fr-node-graph-editor__section-title">Node Inspector</div>',
                '<button type="button" class="fr-node-graph-editor__inspector-toggle" title="Collapse node inspector panel">›</button>',
                '</div>',
                '<div class="fr-node-graph-editor__empty-state">No node selected.</div>',
                '<div class="fr-node-graph-editor__diagnostics"></div>'
            ].join("");

            this.inspectorToggle = this.inspector.querySelector(".fr-node-graph-editor__inspector-toggle");

            if (this.inspectorToggle) {
                this.inspectorToggle.addEventListener("click", () => {
                    this._setInspectorPanelCollapsed(!this._inspectorPanelCollapsed);
                });
            }

            /**
             * Collapsed node inspector toggle rail.
             *
             * @private
             * @type {HTMLElement}
             */
            this.inspectorRail = document.createElement("button");
            this.inspectorRail.type = "button";
            this.inspectorRail.className = "fr-node-graph-editor__inspector-rail";
            this.inspectorRail.title = "Expand node inspector panel";
            this.inspectorRail.textContent = "▴ Node Inspector ▴";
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
                this._selectedNodeId = node && node.properties ? node.properties.nodeId || null : null;
                this._renderNodeInspector();
                this.raiseEvent("selection-change", {
                    nodeId: this._selectedNodeId
                });
            };

            this.graphCanvas.onNodeDeselected = () => {
                this._selectedNodeId = null;
                this._renderNodeInspector();
                this.raiseEvent("selection-change", {
                    nodeId: null
                });
            };
        }

        /**
         * Restrict LiteGraph's built-in UI to actions that go through the draft.
         *
         * LiteGraph's own search box, menus and link-release menu can create
         * arbitrary registered LiteGraph nodes or edit node state (title,
         * properties, colors, ...) that is never written to the draft. They are
         * replaced per canvas instance; global LiteGraph settings are untouched,
         * so other LiteGraph canvases on the page are unaffected. Every hook is
         * guarded, as hook names differ between LiteGraph builds.
         *
         * @private
         * @returns {void}
         */
        _configureLiteGraphUi() {
            const graphCanvas = this.graphCanvas;

            if (!graphCanvas) {
                return;
            }

            // Double-click (and shift + link release) search over all registered LiteGraph types.
            graphCanvas.allow_searchbox = false;  // eslint-disable-line camelcase

            if (typeof graphCanvas.showSearchBox === "function") {
                graphCanvas.showSearchBox = () => undefined;
            }

            if (typeof graphCanvas.getCanvasMenuOptions === "function") {
                graphCanvas.getCanvasMenuOptions = () => undefined;
            }

            // Replaces the whole node menu, including the Clone/Remove entries LiteGraph appends.
            if (typeof graphCanvas.getNodeMenuOptions === "function") {
                graphCanvas.getNodeMenuOptions = (node) => undefined;
            }

            if (typeof graphCanvas.showLinkMenu === "function") {
                graphCanvas.showLinkMenu = (link, event) => undefined;
            }

            // Menu shown when a link is released over empty canvas ("Add Node", "Search").
            if (typeof graphCanvas.showConnectionMenu === "function") {
                graphCanvas.showConnectionMenu = () => undefined;
            }
        }

        /**
         * Render the current draft graph into LiteGraph.
         *
         * Rendering only reads the draft. Callers that change the draft must call
         * _storeDraftGraphLayout() before changing it, so positions dragged in
         * LiteGraph are kept; callers that replace the draft must not, so the old
         * graph's positions do not leak into the new one.
         *
         * @private
         * @returns {void}
         */
        _renderDraftGraph() {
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

                if (this._selectedNodeId && this._liteNodesById[this._selectedNodeId] && typeof this.graphCanvas.selectNode === "function") {
                    this.graphCanvas.selectNode(this._liteNodesById[this._selectedNodeId]);
                }

                if (typeof this.graphCanvas.draw === "function") {
                    this.graphCanvas.draw(true, true);
                }
            } finally {
                this._renderingDraftGraph = false;
            }
        }

        /**
         * Render the node palette.
         *
         * @private
         * @returns {void}
         */
        _renderNodePalette() {
            if (!this.paletteNodeList || !this._nodeClassRegistry || typeof this._nodeClassRegistry.availableShaderNodeClasses !== "function") {
                return;
            }

            const query = ((this.paletteSearchInput && this.paletteSearchInput.value) || "").toLowerCase();
            const nodes = this._nodeClassRegistry.availableShaderNodeClasses();

            this.paletteNodeList.textContent = "";

            for (const NodeClass of nodes) {
                const type = NodeClass.type();
                const name = typeof NodeClass.displayName === "function" ? NodeClass.displayName() : type;
                const description = typeof NodeClass.description === "function" ? NodeClass.description() : "";

                const haystack = `${type} ${name} ${description}`.toLowerCase();

                if (query && !haystack.includes(query)) {
                    continue;
                }

                const item = document.createElement("button");
                item.type = "button";
                item.className = "fr-node-graph-editor__node-item";
                item.innerHTML = [
                    `<span class="fr-node-graph-editor__node-name">${this._escapeHtml(name)}</span>`,
                    `<span class="fr-node-graph-editor__node-type">${this._escapeHtml(type)}</span>`
                ].join("");

                item.addEventListener("click", () => {
                    this.addNode(type);
                });

                if (description) {
                    item.title = description;
                }

                this.paletteNodeList.appendChild(item);
            }
        }

        /**
         * Render the node inspector.
         *
         * @private
         * @returns {void}
         */
        _renderNodeInspector() {
            if (!this.inspector) {
                return;
            }

            const selectedNodeId = this._selectedNodeId;

            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[selectedNodeId];

            if (!selectedNodeId || !nodeConfig) {
                this.inspector.innerHTML = [
                    this._renderInspectorHeaderHtml(),
                    '<div class="fr-node-graph-editor__empty-state">No node selected.</div>',
                    '<div class="fr-node-graph-editor__diagnostics"></div>'
                ].join("");

                this._renderDiagnostics();
                this._bindInspectorToggle();

                return;
            }

            const NodeClass = this._getNodeClass(nodeConfig.type);
            const liteNode = this._liteNodesById[selectedNodeId];
            const portsError = liteNode && liteNode.properties ? liteNode.properties.portsError : undefined;

            const name = NodeClass ? NodeClass.displayName() : (nodeConfig.type || selectedNodeId);
            const description = NodeClass ? NodeClass.description() : "";

            this.inspector.innerHTML = [
                this._renderInspectorHeaderHtml(),
                '<div class="fr-node-graph-editor__field">',
                `<label for="${this._labelInputId}">Label</label>`,
                `<input id="${this._labelInputId}" class="fr-node-graph-editor__label-input" type="text" value="${this._escapeHtml(this._getEditorNodeLabel(selectedNodeId) || name || selectedNodeId)}">`,
                '</div>',
                '<div class="fr-node-graph-editor__field">',
                '<label>Node ID</label>',
                `<code>${this._escapeHtml(selectedNodeId)}</code>`,
                '</div>',
                '<div class="fr-node-graph-editor__field">',
                '<label>Node type</label>',
                `<code>${this._escapeHtml(nodeConfig.type || "unknown")}</code>`,
                '</div>',
                description ? `<p class="fr-node-graph-editor__description">${this._escapeHtml(description)}</p>` : "",
                portsError ? `<p class="fr-node-graph-editor__inspector-error">${this._escapeHtml(portsError)}</p>` : "",
                NodeClass ? this._renderParamsInspectorHtml(NodeClass, nodeConfig) : "",
                NodeClass ? this._renderControlInspectorHtml(selectedNodeId, nodeConfig, NodeClass) : "",
                '<button type="button" class="fr-node-graph-editor__danger-button">Remove node</button>',
                '<div class="fr-node-graph-editor__diagnostics"></div>'
            ].join("");

            this._renderDiagnostics();

            this._bindInspectorToggle();

            const labelInput = this.inspector.querySelector(".fr-node-graph-editor__label-input");

            if (labelInput) {
                labelInput.addEventListener("change", () => {
                    this.setNodeLabel(selectedNodeId, labelInput.value);
                });
            }

            const removeButton = this.inspector.querySelector(".fr-node-graph-editor__danger-button");

            if (removeButton) {
                removeButton.addEventListener("click", () => {
                    this.removeNode(selectedNodeId);
                });
            }

            this._bindParamInspectorEvents(selectedNodeId);
            this._bindControlInspectorEvents(selectedNodeId);
        }

        /**
         * Collapse or expand the node palette panel.
         *
         * @private
         * @param {boolean} collapsed - Whether the palette should be collapsed.
         * @returns {void}
         */
        _setPalettePanelCollapsed(collapsed) {
            this._palettePanelCollapsed = collapsed === true;

            if (this.root) {
                this.root.classList.toggle("fr-node-graph-editor--nodes-collapsed", this._palettePanelCollapsed);
            }

            if (this.paletteToggle) {
                this.paletteToggle.textContent = this._palettePanelCollapsed ? "›" : "‹";
                this.paletteToggle.title = this._palettePanelCollapsed ? "Expand nodes panel" : "Collapse nodes panel";
            }

            this._resizeAfterPanelLayoutChange();
        }

        /**
         * Collapse or expand the node inspector panel.
         *
         * @private
         * @param {boolean} collapsed - Whether the inspector should be collapsed.
         * @returns {void}
         */
        _setInspectorPanelCollapsed(collapsed) {
            this._inspectorPanelCollapsed = collapsed === true;

            if (this.root) {
                this.root.classList.toggle("fr-node-graph-editor--inspector-collapsed", this._inspectorPanelCollapsed);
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
         * Only nodes that still exist in the draft (plus the Graph Output node)
         * are written, so removed nodes do not leave layout entries behind.
         *
         * @private
         * @returns {void}
         */
        _storeDraftGraphLayout() {
            if (this._renderingDraftGraph) {
                return;
            }

            const graphConfig = this._draftGraphConfig;
            const draftNodes = graphConfig.nodes || {};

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

                if (nodeId !== this._graphOutputNodeId && !Object.hasOwn(draftNodes, nodeId)) {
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
         * Create one LiteGraph node from a ShaderNode config.
         *
         * @private
         * @param {string} nodeId - Modular graph node id.
         * @param {object} nodeConfig - Modular graph node config.
         * @param {number} index - Fallback layout index.
         * @param {object} [layout] - Saved editor layout for this node.
         * @returns {object | null} LiteGraph node or `null` if it could not be created.
         */
        _createGraphNode(nodeId, nodeConfig, index, layout = undefined) {
            const NodeClass = this._getNodeClass(nodeConfig.type);

            const title = this._getNodeDisplayTitle(nodeId, nodeConfig, layout);

            const node = new this.LGraphNode(title);

            node.title = title;
            node.size = node.size || [220, 90];
            node.properties = {
                nodeId: nodeId,
                nodeType: nodeConfig.type || null,
                synthetic: false
            };

            node.onConnectionsChange = () => {
                this._handleLiteGraphConnectionChange();
            };

            node.onRemoved = () => {
                this._handleLiteGraphNodeRemoved(nodeId);
            };

            const { inputPorts, outputPorts, error } = this._resolveEditorPorts(nodeId, nodeConfig, NodeClass);

            if (error) {
                node.title = `⚠ ${title}`;
                node.properties.portsError = error.message || String(error);
            }

            for (const [inputPortName, inputPort] of inputPorts.entries()) {
                const input = node.addInput(inputPortName, inputPort.type);

                if (input) {
                    input.single = true;
                    input.label = "";
                    input._frLabel = inputPortName;
                }
            }

            for (const [outputName, outputPort] of outputPorts.entries()) {
                const output = node.addOutput(outputName, outputPort.type);

                if (output) {
                    output.label = "";
                    output._frLabel = outputName;
                }
            }

            this._applyNodeAutoSize(node, inputPorts, outputPorts);

            node.onDrawForeground = (context) => {
                this._drawPortLabels(node, context);
            };

            const position = this._getNodePosition(layout, index);
            node.pos = [position.x, position.y];

            return node;
        }

        /**
         * Resolve the LiteGraph ports for one draft node.
         *
         * Falls back to ports derived from the draft config itself when the node type is
         * unknown or its port resolution throws. Every configured link then stays
         * representable, so it is not dropped when _storeDraftGraphConnections rewrites
         * all `inputs` from LiteGraph links.
         *
         * @private
         * @param {string} nodeId - Modular graph node id.
         * @param {object} nodeConfig - Modular graph node config.
         * @param {?typeof OpenSeadragon.FlexRenderer.ShaderNode} NodeClass - Registered node class, if any.
         * @returns {{inputPorts: Ports, outputPorts: Ports, error: ?Error}} Ports, and the error that forced the fallback.
         */
        _resolveEditorPorts(nodeId, nodeConfig, NodeClass) {
            let error;

            if (NodeClass) {
                try {
                    const params = $.extend({}, NodeClass.defaultParams(), nodeConfig.params);

                    return {
                        inputPorts: NodeClass.resolveInputPorts(params),
                        outputPorts: NodeClass.resolveOutputPorts(params),
                        error: null,
                    };
                } catch (e) {
                    error = e;
                }
            } else {
                error = new Error(`Unknown node type '${nodeConfig.type}'.`);
            }

            const inputPorts = new Map();
            const inputs = nodeConfig.inputs && typeof nodeConfig.inputs === "object" ? nodeConfig.inputs : {};

            for (const inputName of Object.keys(inputs)) {
                inputPorts.set(inputName, { type: "*" });
            }

            const graphConfig = this._draftGraphConfig;
            const references = [graphConfig.output];

            for (const otherConfig of Object.values(graphConfig.nodes || {})) {
                if (otherConfig && otherConfig.inputs && typeof otherConfig.inputs === "object") {
                    references.push(...Object.values(otherConfig.inputs));
                }
            }

            const outputPorts = new Map();
            const prefix = `${nodeId}.`;

            for (const reference of references) {
                if (typeof reference === "string" && reference.startsWith(prefix)) {
                    outputPorts.set(reference.slice(prefix.length), { type: "*" });
                }
            }

            return {
                inputPorts: inputPorts,
                outputPorts: outputPorts,
                error: error,
            };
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
                nodeId: this._graphOutputNodeId,
                nodeType: null,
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
         * Expand a LiteGraph node so custom input/output slot labels do not overlap.
         *
         * @private
         * @param {object} node - LiteGraph node.
         * @param {Ports} inputs - Node input port declarations.
         * @param {Ports} outputs - Node output port declarations.
         * @returns {void}
         */
        _applyNodeAutoSize(node, inputs, outputs) {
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
            const middleGap = 24;
            const horizontalPadding = 32;

            const width = Math.max(
                220,
                Math.ceil(inputWidth + outputWidth + middleGap + horizontalPadding)
            );

            const portCount = Math.max(inputs.size, outputs.size, 1);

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
         * @param {Ports} ports - Node port declarations.
         * @returns {number} Width in pixels.
         */
        _measureWidestPortContent(context, ports) {
            let width = 0;

            for (const [portName, port] of ports.entries()) {
                const labelWidth = context.measureText(portName).width;
                const badgeWidth = this._measureTypeBadge(context, port.type).width;

                width = Math.max(width, labelWidth + 6 + badgeWidth);
            }

            return width;
        }

        /**
         * Draw custom node slot labels and type badges.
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
            this._drawOutputPortLabels(node, context);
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
         * Draw custom output slot labels and type badges.
         *
         * @private
         * @param {object} node - LiteGraph node.
         * @param {CanvasRenderingContext2D} context - LiteGraph canvas context.
         * @returns {void}
         */
        _drawOutputPortLabels(node, context) {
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
                const typeGap = 6;
                const textRight = slotX - socketPadding;

                const typeBadge = this._measureTypeBadge(context, outputType);
                const maxLabelWidth = Math.max(
                    36,
                    node.size[0] * 0.42 - typeBadge.width - typeGap
                );
                const labelText = this._truncateCanvasText(context, label, maxLabelWidth);
                const badgeX = textRight - typeBadge.width;
                const labelX = badgeX - typeGap;

                context.fillStyle = "#d1d5db";
                context.fillText(labelText, labelX, slotY);

                this._drawTypeBadge(context, outputType, badgeX, slotY);

                context.restore();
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
         * Synchronize user-edited LiteGraph links into the draft graph config.
         *
         * @private
         * @returns {void}
         */
        _handleLiteGraphConnectionChange() {
            if (this._renderingDraftGraph || !this.graph || !this._draftGraphConfig) {
                return;
            }

            this._storeDraftGraphConnections();
            this.analyze();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "connection-change"
            });
            this._renderNodeInspector();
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
                this._storeDraftGraphLayout();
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

            if (this._selectedNodeId === nodeId) {
                this._selectedNodeId = null;
            }

            this._renderDraftGraph();
            this.analyze();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "litegraph-remove-node",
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
         * Remove graph references that point to a deleted node.
         *
         * @private
         * @param {string} nodeId - Deleted node id.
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

            const sourceNodeId = sourceNode.properties.nodeId;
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
                '<div class="fr-node-graph-editor__inspector-header">',
                '<div class="fr-node-graph-editor__section-title">Inspector</div>',
                '<button type="button" class="fr-node-graph-editor__inspector-toggle" title="Collapse inspector panel">›</button>',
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
                this.inspector.querySelector(".fr-node-graph-editor__inspector-toggle") :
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
            const target = this.inspector && this.inspector.querySelector(".fr-node-graph-editor__diagnostics");

            if (!target) {
                return;
            }

            const diagnostics = this._diagnostics;

            if (!diagnostics) {
                target.innerHTML = '<div class="fr-node-graph-editor__diagnostic">Graph not analyzed yet.</div>';
                return;
            }

            if (diagnostics.size === 0) {
                target.innerHTML = '<div class="fr-node-graph-editor__diagnostic fr-node-graph-editor__diagnostic--ok">No graph diagnostics.</div>';
                return;
            }

            target.innerHTML = diagnostics.items.map((diagnostic) => {
                const severity = diagnostic.severity;
                const nodeId = diagnostic.details && diagnostic.details.nodeId;

                return [
                    `<div class="fr-node-graph-editor__diagnostic fr-node-graph-editor__diagnostic--${this._escapeHtml(severity)}" data-node-id="${this._escapeHtml(nodeId || "")}">`,
                    `<div class="fr-node-graph-editor__diagnostic-code">${this._escapeHtml(diagnostic.code || "diagnostic")}</div>`,
                    `<div>${this._escapeHtml(diagnostic.message || "Graph diagnostic.")}</div>`,
                    '</div>'
                ].join("");
            }).join("");

            const items = target.querySelectorAll(".fr-node-graph-editor__diagnostic[data-node-id]");

            for (const item of items) {
                const nodeId = item.getAttribute("data-node-id");

                if (!nodeId) {
                    continue;
                }

                item.addEventListener("click", () => {
                    const node = this._liteNodesById[nodeId];

                    if (node && this.graphCanvas && typeof this.graphCanvas.selectNode === "function") {
                        this._selectedNodeId = nodeId;
                        this.graphCanvas.selectNode(node);
                        this._renderNodeInspector();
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

            const diagnostics = this._diagnostics;

            for (const diagnostic of diagnostics) {
                const nodeId = diagnostic && diagnostic.details && diagnostic.details.nodeId;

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
         * Render parameter editors for the selected node.
         *
         * @private
         * @param {typeof OpenSeadragon.FlexRenderer.ShaderNode} NodeClass - Registered node class.
         * @param {object} nodeConfig - Node config.
         * @returns {string} Parameters Inspector HTML.
         */
        _renderParamsInspectorHtml(NodeClass, nodeConfig) {
            const paramSchemas = NodeClass.paramSchemas();

            const params = nodeConfig.params || {};

            const rows = [];

            for (const [paramName, paramSchema] of paramSchemas.entries()) {
                const rawValue = params[paramName] !== undefined ? params[paramName] : paramSchema.default;

                rows.push(this._renderParamEditorHtml(paramName, paramSchema, rawValue));
            }

            if (rows.length === 0) {
                return "";
            }

            return [
                '<div class="fr-node-graph-editor__inspector-group fr-node-graph-editor__inspector-group--params">',
                '<div class="fr-node-graph-editor__inspector-subtitle">Parameters</div>',
                rows.join(""),
                '</div>'
            ].join("");
        }

        /**
         * Render one parameter editor.
         *
         * @private
         * @param {string} paramName - Node parameter name.
         * @param {ParamSchema} paramSchema - Node parameter schema.
         * @param {*} rawValue - Raw parameter value.
         * @returns {string} Parameter editor HTML.
         */
        _renderParamEditorHtml(paramName, paramSchema, rawValue) {
            const title = paramSchema.title || paramName;
            const description = paramSchema.description || "";
            const type = paramSchema.type;

            switch (type) {
                case "boolean": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : false;
                    const value = typeof rawValue === "boolean" ? rawValue : defaultValue;

                    return [
                        `<fieldset class="fr-node-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="boolean">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-node-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            '<label class="fr-node-graph-editor__param-row">',
                                `<span>${this._escapeHtml(paramName)}</span>`,
                                `<input class="fr-node-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-value-type="${this._escapeHtml(type)}" type="checkbox" ${value ? 'checked' : ''}>`,
                            '</label>',
                        `</fieldset>`,
                    ].join("");
                }

                case "integer": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : 0;
                    const value = Number.isInteger(rawValue) ? rawValue : defaultValue;

                    return [
                        `<fieldset class="fr-node-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="integer">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-node-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            '<label class="fr-node-graph-editor__param-row">',
                                `<span>${this._escapeHtml(paramName)}</span>`,
                                `<input class="fr-node-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-value-type="${this._escapeHtml(type)}" type="number" step="1" value="${value}">`,
                            '</label>',
                        `</fieldset>`,
                    ].join("");
                }

                case "number": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : 0;
                    const value = Number.isFinite(rawValue) ? rawValue : defaultValue;

                    return [
                        `<fieldset class="fr-node-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="number">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-node-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            '<label class="fr-node-graph-editor__param-row">',
                                `<span>${this._escapeHtml(paramName)}</span>`,
                                `<input class="fr-node-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-value-type="${this._escapeHtml(type)}" type="number" value="${value}">`,
                            '</label>',
                        `</fieldset>`,
                    ].join("");
                }

                case "string": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : "";
                    const value = typeof rawValue === "string" ? rawValue : defaultValue;

                    return [
                        `<fieldset class="fr-node-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="string">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-node-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            '<label class="fr-node-graph-editor__param-row">',
                                `<span>${this._escapeHtml(paramName)}</span>`,
                                `<input class="fr-node-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-value-type="${this._escapeHtml(type)}" type="text" value="${this._escapeHtml(value)}">`,
                            '</label>',
                        `</fieldset>`,
                    ].join("");
                }

                case "array": {
                    const defaultValue = paramSchema.default !== undefined ? paramSchema.default : [];
                    const value = Array.isArray(rawValue) ? rawValue : defaultValue;

                    const itemSchema = paramSchema.itemSchema;

                    return [
                        `<fieldset class="fr-node-graph-editor__param" data-param-name="${this._escapeHtml(paramName)}" data-param-type="array">`,
                            `<legend>${this._escapeHtml(title)}</legend>`,
                            description ? `<p class="fr-node-graph-editor__param-description">${this._escapeHtml(description)}</p>` : "",
                            `<div class="fr-node-graph-editor__param-array">`,
                                value.map((rawItemValue, index) => this._renderArrayParamItemEditorHtml(paramName, itemSchema, rawItemValue, index)).join(""),
                            `</div>`,
                            `<button type="button" class="fr-node-graph-editor__param-array-item-add" data-param-name="${this._escapeHtml(paramName)}">Add item</button>`,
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
         * @param {string} paramName - Node array parameter name.
         * @param {ParamSchema} itemSchema - Node array parameter item schema.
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
                        '<label class="fr-node-graph-editor__param-row">',
                            `<span>${this._escapeHtml(paramName)}[${index}]</span>`,
                            `<input class="fr-node-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-value-type="${this._escapeHtml(type)}" data-param-array-item-index="${index}" type="checkbox" ${value ? 'checked' : ''}>`,
                            `<button type="button" class="fr-node-graph-editor__param-row-remove" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" title="Remove item">×</button>`,
                        '</label>',
                    ].join("");
                }

                case "integer": {
                    const defaultValue = itemSchema.default !== undefined ? itemSchema.default : 0;
                    const value = Number.isInteger(rawItemValue) ? rawItemValue : defaultValue;

                    return [
                        '<label class="fr-node-graph-editor__param-row">',
                            `<span>${this._escapeHtml(paramName)}[${index}]</span>`,
                            `<input class="fr-node-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-value-type="${this._escapeHtml(type)}" data-param-array-item-index="${index}" type="number" step="1" value="${value}">`,
                            `<button type="button" class="fr-node-graph-editor__param-row-remove" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" title="Remove item">×</button>`,
                        '</label>',
                    ].join("");
                }

                case "number": {
                    const defaultValue = itemSchema.default !== undefined ? itemSchema.default : 0;
                    const value = Number.isFinite(rawItemValue) ? rawItemValue : defaultValue;

                    return [
                        '<label class="fr-node-graph-editor__param-row">',
                            `<span>${this._escapeHtml(paramName)}[${index}]</span>`,
                            `<input class="fr-node-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-value-type="${this._escapeHtml(type)}" data-param-array-item-index="${index}" type="number" value="${value}">`,
                            `<button type="button" class="fr-node-graph-editor__param-row-remove" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" title="Remove item">×</button>`,
                        '</label>',
                    ].join("");
                }

                case "string": {
                    const defaultValue = itemSchema.default !== undefined ? itemSchema.default : "";
                    const value = typeof rawItemValue === "string" ? rawItemValue : defaultValue;

                    return [
                        '<label class="fr-node-graph-editor__param-row">',
                            `<span>${this._escapeHtml(paramName)}[${index}]</span>`,
                            `<input class="fr-node-graph-editor__param-input" data-param-name="${this._escapeHtml(paramName)}" data-param-value-type="${this._escapeHtml(type)}" data-param-array-item-index="${index}" type="text" value="${this._escapeHtml(value)}">`,
                            `<button type="button" class="fr-node-graph-editor__param-row-remove" data-param-name="${this._escapeHtml(paramName)}" data-param-array-item-index="${index}" title="Remove item">×</button>`,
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
         * @param {string} nodeId - Node id.
         * @param {object} nodeConfig - Node config.
         * @param {typeof OpenSeadragon.FlexRenderer.ShaderNode} NodeClass - Node class.
         * @returns {string} Control editor HTML.
         */
        _renderControlInspectorHtml(nodeId, nodeConfig, NodeClass) {
            const controlDefinitions = NodeClass.controlDefinitions();

            const controlNames = [...controlDefinitions.keys()].filter((controlName) => {
                return !!controlDefinitions.get(controlName);
            });

            if (!controlNames.length) {
                return [
                    '<div class="fr-node-graph-editor__section-title">Controls</div>',
                    '<div class="fr-node-graph-editor__empty-state">This node declares no editable controls.</div>'
                ].join("");
            }

            return [
                '<div class="fr-node-graph-editor__section-title">Controls</div>',
                ...controlNames.map((controlName) => {
                    const controlDefinition = controlDefinitions.get(controlName);
                    const params = this._getStoredControlParams(nodeConfig, controlName, controlDefinition);
                    const type = params.type || (controlDefinition.default && controlDefinition.default.type) || "";
                    const compatibleTypes = this._getCompatibleControlTypes(controlDefinition);
                    const commonFields = ["title", "default", "min", "max", "step", "interactive", "options"];
                    const currentIsListed = compatibleTypes.some((descriptor) => descriptor.type === type);

                    // Keep the stored type visible even when it is not offered, so the select shows
                    // what is configured (and choosing a listed type still fires a change).
                    const typeOptions = [
                        type && !currentIsListed ?
                            `<option value="${this._escapeHtml(type)}" selected disabled>${this._escapeHtml(type)} (current, not offered)</option>` :
                            "",
                        ...compatibleTypes.map((descriptor) => {
                            const selected = descriptor.type === type ? "selected" : "";

                            return `<option value="${this._escapeHtml(descriptor.type)}" ${selected}>${this._escapeHtml(descriptor.type)} (${this._escapeHtml(descriptor.glType)})</option>`;
                        }),
                        !compatibleTypes.length && !type ?
                            '<option value="" selected disabled>No compatible control types</option>' :
                            ""
                    ].join("");

                    return [
                        `<fieldset class="fr-node-graph-editor__control" data-control-name="${this._escapeHtml(controlName)}">`,
                        `<legend>${this._escapeHtml(controlName)}</legend>`,
                        '<label class="fr-node-graph-editor__control-row">',
                        '<span>Type</span>',
                        `<select class="fr-node-graph-editor__control-type" data-control-field="type">${typeOptions}</select>`,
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
            if (fieldName === "default") {
                return this._renderControlDefaultFieldHtml(value);
            }

            if (fieldName === "interactive") {
                const checked = value !== false ? "checked" : "";

                return [
                    '<label class="fr-node-graph-editor__control-row">',
                    '<span>interactive</span>',
                    `<input class="fr-node-graph-editor__control-field" data-control-field="interactive" type="checkbox" ${checked}>`,
                    '</label>'
                ].join("");
            }

            if (fieldName === "options") {
                const text = value === undefined ? "" : JSON.stringify(value, null, 2);

                return [
                    '<label class="fr-node-graph-editor__control-row fr-node-graph-editor__control-row--stacked">',
                    '<span>options</span>',
                    `<textarea class="fr-node-graph-editor__control-field" data-control-field="options" spellcheck="false">${this._escapeHtml(text)}</textarea>`,
                    '</label>'
                ].join("");
            }

            const inputType = fieldName === "min" || fieldName === "max" || fieldName === "step" ? "number" : "text";
            const valueText = value === undefined ? "" : String(value);

            return [
                '<label class="fr-node-graph-editor__control-row">',
                `<span>${this._escapeHtml(fieldName)}</span>`,
                `<input class="fr-node-graph-editor__control-field" data-control-field="${this._escapeHtml(fieldName)}" type="${inputType}" value="${this._escapeHtml(valueText)}">`,
                '</label>'
            ].join("");
        }

        /**
         * Return the value kind used to edit and parse a control `default`.
         *
         * @private
         * @param {*} value - Current control default.
         * @returns {"boolean" | "number" | "json" | "color" | "string"} Value kind.
         */
        _getControlValueKind(value) {
            if (typeof value === "boolean") {
                return "boolean";
            }

            if (typeof value === "number") {
                return "number";
            }

            if (value !== null && typeof value === "object") {
                return "json";
            }

            if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) {
                return "color";
            }

            return "string";
        }

        /**
         * Render the control `default` field with an input matching its value kind.
         *
         * @private
         * @param {*} value - Current control default.
         * @returns {string} Field HTML.
         */
        _renderControlDefaultFieldHtml(value) {
            const kind = this._getControlValueKind(value);
            const attrs = `class="fr-node-graph-editor__control-field" data-control-field="default" data-value-kind="${kind}"`;
            const row = (input, stacked = false) => [
                `<label class="fr-node-graph-editor__control-row${stacked ? " fr-node-graph-editor__control-row--stacked" : ""}">`,
                '<span>default</span>',
                input,
                '</label>'
            ].join("");

            switch (kind) {
                case "boolean":
                    return row(`<input ${attrs} type="checkbox" ${value ? "checked" : ""}>`);

                case "number":
                    return row(`<input ${attrs} type="number" step="any" value="${this._escapeHtml(value)}">`);

                case "color":
                    return row(`<input ${attrs} type="color" value="${this._escapeHtml(value.toLowerCase())}">`);

                case "json":
                    return row(`<textarea ${attrs} spellcheck="false">${this._escapeHtml(JSON.stringify(value, null, 2))}</textarea>`, true);

                default:
                    return row(`<input ${attrs} type="text" value="${this._escapeHtml(value)}">`);
            }
        }

        /**
         * Parse a control field value by its value kind.
         *
         * @private
         * @param {HTMLInputElement | HTMLTextAreaElement} field - Field element.
         * @param {string} kind - Value kind from _getControlValueKind.
         * @returns {{ok: boolean, value: *, error: ?string}} Parse result; value is undefined when not ok.
         */
        _parseControlValue(field, kind) {
            switch (kind) {
                case "boolean":
                    return { ok: true, value: field.checked, error: null };

                case "number": {
                    const value = field.value.trim() === "" ? NaN : Number(field.value);

                    return Number.isFinite(value) ?
                        { ok: true, value: value, error: null } :
                        { ok: false, value: undefined, error: "Expected a number." };
                }

                case "json":
                    try {
                        return { ok: true, value: JSON.parse(field.value), error: null };
                    } catch (e) {
                        return { ok: false, value: undefined, error: `Invalid JSON: ${e.message}` };
                    }

                default:
                    return { ok: true, value: field.value, error: null };
            }
        }

        /**
         * Bind selected-node control editor events.
         *
         * @private
         * @param {string} nodeId - Selected node id.
         * @returns {void}
         */
        _bindControlInspectorEvents(nodeId) {
            const controls = this.inspector.querySelectorAll(".fr-node-graph-editor__control");

            for (const control of controls) {
                const controlName = control.getAttribute("data-control-name");

                const typeSelect = control.querySelector(".fr-node-graph-editor__control-type");
                if (typeSelect) {
                    typeSelect.addEventListener("change", () => {
                        this._setControlTypeFromInspector(nodeId, controlName, typeSelect.value);
                    });
                }

                const fields = control.querySelectorAll(".fr-node-graph-editor__control-field");
                for (const field of fields) {
                    field.addEventListener("change", () => {
                        const fieldName = field.getAttribute("data-control-field");
                        let value;

                        if (fieldName === "default") {
                            const parsed = this._parseControlValue(field, field.getAttribute("data-value-kind"));

                            if (!parsed.ok) {
                                // Keep the stored value; flag the field until the input is valid.
                                field.classList.add("fr-node-graph-editor__control-field--invalid");
                                field.setAttribute("aria-invalid", "true");
                                field.title = parsed.error;
                                return;
                            }

                            value = parsed.value;
                        } else {
                            value = this._readControlFieldValue(field, fieldName);
                        }

                        this.setNodeControlParams(nodeId, controlName, {
                            [fieldName]: value
                        });
                    });
                }
            }
        }

        /**
         * Bind selected-node parameter editor events.
         *
         * @private
         * @param {string} nodeId - Selected node id.
         * @returns {void}
         */
        _bindParamInspectorEvents(nodeId) {
            const fields = this.inspector.querySelectorAll(".fr-node-graph-editor__param-input");

            for (const field of fields) {
                field.addEventListener("change", () => {
                    const paramName = field.getAttribute("data-param-name");
                    const rawIndex = field.getAttribute("data-param-array-item-index");
                    const index = rawIndex === null ? null : Number(rawIndex);

                    this._setParamFromInspector(nodeId, paramName, index, this._readParamFieldValue(field));
                });
            }

            const addButtons = this.inspector.querySelectorAll(".fr-node-graph-editor__param-array-item-add");

            for (const button of addButtons) {
                button.addEventListener("click", () => {
                    const paramName = button.getAttribute("data-param-name");

                    this._appendArrayParamItemFromInspector(nodeId, paramName);
                });
            }

            const removeButtons = this.inspector.querySelectorAll(".fr-node-graph-editor__param-row-remove");

            for (const button of removeButtons) {
                button.addEventListener("click", () => {
                    const paramName = button.getAttribute("data-param-name");
                    const index = Number(button.getAttribute("data-param-array-item-index"));

                    this._removeArrayParamItemFromInspector(nodeId, paramName, index);
                });
            }
        }

        /**
         * Read one parameter field value, parsed by its schema value type.
         *
         * Values are not clamped or rounded: out-of-range or non-integer input is
         * left for graph analysis to report.
         *
         * @private
         * @param {HTMLInputElement} field - Parameter input element.
         * @returns {boolean | number | string | undefined} Parsed value; undefined for an empty numeric field.
         */
        _readParamFieldValue(field) {
            switch (field.getAttribute("data-param-value-type")) {
                case "boolean":
                    return field.checked;

                case "integer":
                case "number":
                    return field.value.trim() === "" ? undefined : Number(field.value);

                default:
                    return field.value;
            }
        }

        /**
         * Return the schema of one parameter of a draft node.
         *
         * @private
         * @param {object} nodeConfig - Node config.
         * @param {string} paramName - Node param name.
         * @returns {?ParamSchema} Param schema, or null when unknown.
         */
        _getParamSchema(nodeConfig, paramName) {
            const NodeClass = nodeConfig ? this._getNodeClass(nodeConfig.type) : null;

            return NodeClass ? NodeClass.paramSchemas().get(paramName) || null : null;
        }

        /**
         * Return a copy of an array param's current value, falling back to its schema default.
         *
         * @private
         * @param {object} nodeConfig - Node config.
         * @param {string} paramName - Node param name.
         * @param {?ParamSchema} paramSchema - Param schema.
         * @returns {Array<*>} Array copy.
         */
        _getArrayParamValues(nodeConfig, paramName, paramSchema) {
            const stored = nodeConfig.params && nodeConfig.params[paramName];

            if (Array.isArray(stored)) {
                return stored.slice();
            }

            return paramSchema && Array.isArray(paramSchema.default) ? paramSchema.default.slice() : [];
        }

        /**
         * Ensure a draft node config has a params object.
         *
         * @private
         * @param {object} nodeConfig - Node config.
         * @returns {object} The params object.
         */
        _ensureNodeParams(nodeConfig) {
            if (!nodeConfig.params || typeof nodeConfig.params !== "object" || Array.isArray(nodeConfig.params)) {
                nodeConfig.params = {};
            }

            return nodeConfig.params;
        }

        /**
         * Update one parameter (or one array param item) from an Inspector field.
         *
         * @private
         * @param {string} nodeId - Selected node id.
         * @param {string} paramName - Node param name.
         * @param {?number} index - Array item index, or null for non-array params.
         * @param {*} value - Parsed field value.
         * @returns {void}
         */
        _setParamFromInspector(nodeId, paramName, index, value) {
            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];

            if (!nodeConfig || !paramName) {
                return;
            }

            const params = this._ensureNodeParams(nodeConfig);

            if (index !== null) {
                const values = this._getArrayParamValues(nodeConfig, paramName, this._getParamSchema(nodeConfig, paramName));
                values[index] = value;
                params[paramName] = values;
            } else if (value === undefined) {
                delete params[paramName];
            } else {
                params[paramName] = value;
            }

            this._commitParamInspectorChange(nodeId, "param-change");
        }

        /**
         * Append one item to an array param.
         *
         * The new item repeats the last one, or else uses the item schema default.
         * Nothing is appended once the schema's maxItemCount is reached.
         *
         * @private
         * @param {string} nodeId - Selected node id.
         * @param {string} paramName - Node param name.
         * @returns {void}
         */
        _appendArrayParamItemFromInspector(nodeId, paramName) {
            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];

            if (!nodeConfig || !paramName) {
                return;
            }

            const paramSchema = this._getParamSchema(nodeConfig, paramName);
            const values = this._getArrayParamValues(nodeConfig, paramName, paramSchema);

            if (paramSchema && paramSchema.maxItemCount !== undefined && values.length >= paramSchema.maxItemCount) {
                return;
            }

            const itemSchema = paramSchema && paramSchema.itemSchema;
            const typeDefaults = { boolean: false, integer: 0, number: 0, string: "" };
            const fallback = itemSchema && itemSchema.default !== undefined ?
                itemSchema.default :
                typeDefaults[itemSchema && itemSchema.type];

            values.push(values.length ? structuredClone(values[values.length - 1]) : fallback);
            this._ensureNodeParams(nodeConfig)[paramName] = values;

            this._commitParamInspectorChange(nodeId, "param-array-item-add");
        }

        /**
         * Remove one item from an array param.
         *
         * Nothing is removed once the schema's minItemCount (default 0) is reached.
         *
         * @private
         * @param {string} nodeId - Selected node id.
         * @param {string} paramName - Node param name.
         * @param {number} index - Index to remove.
         * @returns {void}
         */
        _removeArrayParamItemFromInspector(nodeId, paramName, index) {
            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];

            if (!nodeConfig || !paramName) {
                return;
            }

            const paramSchema = this._getParamSchema(nodeConfig, paramName);
            const values = this._getArrayParamValues(nodeConfig, paramName, paramSchema);
            const minItemCount = paramSchema && paramSchema.minItemCount !== undefined ? paramSchema.minItemCount : 0;

            if (values.length <= minItemCount) {
                return;
            }

            values.splice(index, 1);
            this._ensureNodeParams(nodeConfig)[paramName] = values;

            this._commitParamInspectorChange(nodeId, "param-array-item-remove");
        }

        /**
         * Commit a parameter Inspector change into the draft graph.
         *
         * Ports may depend on any param (e.g. channelCount, mode), so the LiteGraph
         * graph is always rebuilt, preserving the selected node. Analysis runs after
         * the rebuild so diagnostic highlights land on the new LiteGraph nodes.
         *
         * @private
         * @param {string} nodeId - Changed node id.
         * @param {string} reason - Draft change reason.
         * @returns {void}
         */
        _commitParamInspectorChange(nodeId, reason) {
            this._storeDraftGraphLayout();
            this._selectedNodeId = nodeId;

            this._renderDraftGraph();
            this.analyze();
            this._renderNodeInspector();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: reason,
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
         * Change a node-local control type from the inspector.
         *
         * @private
         * @param {string} nodeId - Node id.
         * @param {string} controlName - Node control name.
         * @param {string} type - Selected UI control type.
         * @returns {void}
         */
        _setControlTypeFromInspector(nodeId, controlName, type) {
            const descriptor = this._describeControlType(type);
            const graphConfig = this._draftGraphConfig;
            const nodeConfig = graphConfig.nodes && graphConfig.nodes[nodeId];
            const NodeClass = nodeConfig ? this._getNodeClass(nodeConfig.type) : null;
            const controlDefinition = this._getNodeControlDefinition(NodeClass, controlName);

            if (!descriptor || !nodeConfig || !controlDefinition) {
                return;
            }

            // The new config replaces the stored one: start from the new type's
            // defaults and keep only current values the new type can use.
            const current = this._getStoredControlParams(nodeConfig, controlName, controlDefinition);
            const typeDefaults = descriptor.defaults && typeof descriptor.defaults === "object" ? descriptor.defaults : {};
            const sameKind = (a, b) => Array.isArray(a) === Array.isArray(b) && typeof a === typeof b;
            const kept = {};

            for (const field of ["title", "interactive"]) {
                if (Object.hasOwn(current, field)) {
                    kept[field] = current[field];
                }
            }

            for (const field of Object.keys(typeDefaults)) {
                if (field !== "type" && Object.hasOwn(current, field) && sameKind(current[field], typeDefaults[field])) {
                    kept[field] = current[field];
                }
            }

            if (!nodeConfig.controls || typeof nodeConfig.controls !== "object" || Array.isArray(nodeConfig.controls)) {
                nodeConfig.controls = {};
            }

            nodeConfig.controls[controlName] = this._mergeControlParams(typeDefaults, kept, {
                type: type
            });

            this.analyze();
            this._renderNodeInspector();

            this.raiseEvent("draft-change", {
                graphConfig: this.getDraftGraphConfig(),
                reason: "set-node-control-params",
                nodeId: nodeId,
                controlName: controlName
            });
        }

        /**
         * Merge control param objects field by field.
         *
         * Later sources replace earlier fields wholesale, including arrays and
         * nested objects, so lists such as `options` can shrink. The result is a
         * deep copy that shares nothing with the sources; undefined fields are dropped.
         *
         * @private
         * @param {...?object} sources - Control param objects, lowest precedence first.
         * @returns {object} Merged control params.
         */
        _mergeControlParams(...sources) {
            const merged = {};

            for (const source of sources) {
                if (source && typeof source === "object" && !Array.isArray(source)) {
                    Object.assign(merged, source);
                }
            }

            return $.extend(true, {}, merged);
        }

        /**
         * Return one node control definition.
         *
         * @private
         * @param {?Function} NodeClass - Node class.
         * @param {string} controlName - Control name.
         * @returns {?object} Control definition.
         */
        _getNodeControlDefinition(NodeClass, controlName) {
            const controlDefinitions = NodeClass ? NodeClass.controlDefinitions() : null;
            const controlDefinition = controlDefinitions ? controlDefinitions.get(controlName) : undefined;

            return controlDefinition || null;
        }

        /**
         * Return stored params for one node-local control as an object.
         *
         * The control definition's defaults describe the definition's own control
         * type, so they are applied only when the stored type matches it (or no
         * type is stored).
         *
         * @private
         * @param {object} nodeConfig - Node config.
         * @param {string} controlName - Control name.
         * @param {object} controlDefinition - Node control definition.
         * @returns {object} Control params object.
         */
        _getStoredControlParams(nodeConfig, controlName, controlDefinition) {
            const controls = nodeConfig.controls || {};
            const stored = controls[controlName];
            const defaults = controlDefinition && controlDefinition.default && typeof controlDefinition.default === "object" ?
                controlDefinition.default :
                {};

            if (stored && typeof stored === "object" && !Array.isArray(stored)) {
                const sameType = !stored.type || !defaults.type || stored.type === defaults.type;

                return this._mergeControlParams(sameType ? defaults : {}, stored);
            }

            if (stored !== undefined) {
                return this._mergeControlParams(defaults, {
                    default: stored
                });
            }

            return this._mergeControlParams(defaults);
        }

        /**
         * Return UI control descriptors compatible with a node control definition.
         *
         * @private
         * @param {object} controlDefinition - Node control definition.
         * @returns {object[]} Compatible UI control descriptors.
         */
        _getCompatibleControlTypes(controlDefinition) {
            const descriptors = this._describeControlTypes();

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
         * Describe every registered UI control type as `{type, glType, defaults}`.
         *
         * Uses `UIControls.describeTypes()` when the UIControls build provides it. Otherwise each
         * type from `UIControls.types()` is built once with `UIControls.build()` against a probe
         * layer (the approach ShaderConfigurator uses) to read its GLSL type and default params.
         * The result is cached per editor instance.
         *
         * @private
         * @returns {Array<{type: string, glType: string, defaults: object}>} Control type descriptors.
         */
        _describeControlTypes() {
            if (this._controlTypeDescriptors) {
                return this._controlTypeDescriptors;
            }

            const UIControls = $.FlexRenderer.UIControls;
            let descriptors = [];

            if (UIControls && typeof UIControls.describeTypes === "function") {
                descriptors = UIControls.describeTypes() || [];
            } else if (UIControls && typeof UIControls.types === "function" && typeof UIControls.build === "function") {
                const owner = this._createControlProbeOwner();

                if (owner) {
                    for (const type of UIControls.types()) {
                        try {
                            const control = UIControls.build(owner, type, {
                                default: { type: type },
                                accepts: () => true
                            }, Date.now(), {});

                            descriptors.push({
                                type: type,
                                glType: control.type,
                                defaults: this._readControlTypeDefaults(control)
                            });
                        } catch (e) {
                            $.console.warn(`ShaderNodeGraphEditor: UI control type '${type}' could not be described and is not offered.`, e);
                        }
                    }
                }
            }

            if (!descriptors.length) {
                $.console.warn("ShaderNodeGraphEditor: no UI control types could be described; control types cannot be changed.");
            }

            this._controlTypeDescriptors = descriptors;

            return descriptors;
        }

        /**
         * Return the descriptor of one UI control type.
         *
         * @private
         * @param {string} type - UI control type.
         * @returns {?{type: string, glType: string, defaults: object}} Descriptor, or null when unknown.
         */
        _describeControlType(type) {
            return this._describeControlTypes().find((descriptor) => descriptor.type === type) || null;
        }

        /**
         * Read the default params of a built UI control as plain JSON data.
         *
         * @private
         * @param {object} control - Built UI control.
         * @returns {object} Default params (functions and other non-JSON values dropped).
         */
        _readControlTypeDefaults(control) {
            let defaults;

            try {
                defaults = control.supports || control.params || {};
            } catch (e) {
                defaults = {};
            }

            try {
                return JSON.parse(JSON.stringify(defaults)) || {};
            } catch (e) {
                return {};
            }
        }

        /**
         * Create a throwaway layer to own probe UI controls built by _describeControlTypes().
         *
         * Mirrors the probe ShaderConfigurator builds for the same purpose.
         *
         * @private
         * @returns {?object} Constructed layer, or null when no "identity" layer is registered.
         */
        _createControlProbeOwner() {
            const Registry = $.FlexRenderer.ShaderLayerRegistry;
            const ShaderLayer = Registry && typeof Registry.get === "function" ? Registry.get("identity") : undefined;

            if (!ShaderLayer) {
                $.console.warn("ShaderNodeGraphEditor: the 'identity' ShaderLayer is not registered; UI control types cannot be described.");
                return null;
            }

            try {
                const owner = new ShaderLayer("fr_node_graph_editor_probe", {
                    shaderConfig: {
                        id: "fr_node_graph_editor_probe",
                        name: "Layer",
                        type: "identity",
                        visible: 1,
                        fixed: false,
                        tiledImages: [0],
                        params: {},
                        cache: {}
                    },
                    backend: {
                        supportedUseModes: ["show"],
                        includeGlobalCode: () => {}
                    },
                    params: {},
                    interactive: false,
                    invalidate: () => {},
                    rebuild: () => {},
                    refetch: () => {}
                });

                owner.construct({}, [0]);

                return owner;
            } catch (e) {
                $.console.warn("ShaderNodeGraphEditor: could not create the probe layer for UI control types.", e);
                return null;
            }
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
         * Return a registered node class by type.
         *
         * @private
         * @param {string} type - Node type.
         * @returns {typeof OpenSeadragon.FlexRenderer.ShaderNode | null} Node class, if registered.
         */
        _getNodeClass(type) {
            if (!type || !this._nodeClassRegistry) {
                return null;
            }

            if (typeof this._nodeClassRegistry.get === "function") {
                return this._nodeClassRegistry.get(type) || null;
            }

            return null;
        }

        /**
         * Create a unique graph node id from a node type.
         *
         * @private
         * @param {string} nodeType - Registered ShaderNode type.
         * @returns {string} Unique node id.
         */
        _createUniqueNodeId(nodeType) {
            const graphConfig = this._draftGraphConfig || {};
            const nodes = graphConfig.nodes || {};
            let base = String(nodeType || "node").replace(/[^0-9a-zA-Z_]/g, "_");
            base = base.replace(/_+/g, "_").replace(/^_+/, "");

            if (!base) {
                base = "node";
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
         * Explicit options.x/options.y are used as the node's top-left corner.
         * Otherwise the view center in graph space is returned; addNode() then
         * centers the built node on it via _placeNewLiteNode().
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

            if (canvas && ds && typeof ds.convertCanvasToOffset === "function") {
                const center = ds.convertCanvasToOffset([canvas.width * 0.5, canvas.height * 0.5]);

                if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
                    return {
                        x: Math.round(center[0]),
                        y: Math.round(center[1])
                    };
                }
            }

            // LiteGraph maps graph to canvas as (graph + offset) * scale.
            if (canvas && ds && Array.isArray(ds.offset) && Number.isFinite(ds.scale) && ds.scale !== 0) {
                return {
                    x: Math.round(canvas.width * 0.5 / ds.scale - ds.offset[0]),
                    y: Math.round(canvas.height * 0.5 / ds.scale - ds.offset[1])
                };
            }

            const count = this._draftGraphConfig && this._draftGraphConfig.nodes ?
                Object.keys(this._draftGraphConfig.nodes).length :
                0;

            return this._getNodePosition(undefined, count);
        }

        /**
         * Center a newly added LiteGraph node on its initial position and offset
         * it diagonally while another node already occupies that spot.
         *
         * @private
         * @param {string} nodeId - New node id.
         * @returns {void}
         */
        _placeNewLiteNode(nodeId) {
            const node = this._liteNodesById[nodeId];

            if (!node || !node.pos || !node.size) {
                return;
            }

            const step = 30;
            const others = Object.keys(this._liteNodesById)
                .filter((id) => id !== nodeId)
                .map((id) => this._liteNodesById[id])
                .filter((other) => other && other.pos);

            const isOccupied = (x, y) => others.some((other) => {
                return Math.abs(other.pos[0] - x) < step / 2 && Math.abs(other.pos[1] - y) < step / 2;
            });

            let x = Math.round(node.pos[0] - node.size[0] / 2);
            let y = Math.round(node.pos[1] - node.size[1] / 2);

            for (let attempt = 0; attempt < 20 && isOccupied(x, y); attempt++) {
                x += step;
                y += step;
            }

            node.pos = [x, y];
            this._storeDraftGraphLayout();
        }

        /**
         * Return the display title for a node.
         *
         * @private
         * @param {string} nodeId - Node ID.
         * @param {object} nodeConfig - Node config.
         * @param {object|undefined} layout - Saved node layout.
         * @returns {string} Node title.
         */
        _getNodeDisplayTitle(nodeId, nodeConfig, layout) {
            const label = layout && typeof layout.label === "string" ? layout.label : null;

            if (label) {
                return label;
            }

            const NodeClass = this._getNodeClass(nodeConfig.type);

            if (NodeClass && typeof NodeClass.displayName === "function") {
                return NodeClass.displayName();
            }

            return nodeConfig.type || nodeId;
        }

        /**
         * Return the editor label saved for a node.
         *
         * @private
         * @param {string} nodeId - Node id.
         * @returns {?string} Saved label.
         */
        _getEditorNodeLabel(nodeId) {
            const editor = this._draftGraphConfig && this._draftGraphConfig.editor;
            const nodes = editor && editor.nodes;
            const node = nodes && nodes[nodeId];

            return node && typeof node.label === "string" ? node.label : null;
        }

        /**
         * Return the slot index with the given name.
         *
         * @private
         * @param {Array<object> | undefined} slots - LiteGraph slot list.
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
         * Return a copy of a graph config without its editor-only layout metadata.
         *
         * @private
         * @param {object} graphConfig - Graph config.
         * @returns {object} Copy without the `editor` key.
         */
        _withoutEditorLayout(graphConfig) {
            const copy = this._cloneGraphConfig(graphConfig);

            delete copy.editor;

            return copy;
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
                throw new Error("ShaderNodeGraphEditor has been destroyed.");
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
            const styleId = "fr-node-graph-editor-default-styles";

            if (document.getElementById(styleId)) {
                return;
            }

            const style = document.createElement("style");
            style.id = styleId;
            style.textContent = `
.fr-node-graph-editor {
    display: grid;
    grid-template-columns: 220px 0 minmax(300px, 1fr) 0 280px;
    min-height: 360px;
    border: 1px solid #333;
    background: #1f1f1f;
    color: #e8e8e8;
    font: 12px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    overflow: hidden;
}

.fr-node-graph-editor__palette,
.fr-node-graph-editor__inspector {
    min-width: 0;
    padding: 10px;
    background: #252525;
    overflow: auto;
}

.fr-node-graph-editor__palette {
    grid-column: 1;
    transition: transform 160ms ease, opacity 160ms ease;
    z-index: 2;
}

.fr-node-graph-editor__palette-rail {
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

.fr-node-graph-editor__canvas-host {
    grid-column: 3;
}

.fr-node-graph-editor__inspector-rail {
    grid-column: 4;
}

.fr-node-graph-editor__inspector {
    grid-column: 5;
}

.fr-node-graph-editor__palette-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
}

.fr-node-graph-editor__palette-header .fr-node-graph-editor__section-title {
    margin-bottom: 0;
}

.fr-node-graph-editor__palette-toggle {
    width: 24px;
    height: 22px;
    padding: 0;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
    cursor: pointer;
}

.fr-node-graph-editor__palette-toggle:hover,
.fr-node-graph-editor__palette-rail:hover {
    background: #2a2a2a;
}

.fr-node-graph-editor--nodes-collapsed {
    grid-template-columns: 0 28px minmax(300px, 1fr) 0 280px;
}

.fr-node-graph-editor--nodes-collapsed .fr-node-graph-editor__palette {
    transform: translateX(-100%);
    opacity: 0;
    pointer-events: none;
}

.fr-node-graph-editor--nodes-collapsed .fr-node-graph-editor__palette-rail {
    opacity: 1;
    pointer-events: auto;
}

.fr-node-graph-editor__inspector-rail {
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

.fr-node-graph-editor__inspector-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
}

.fr-node-graph-editor__inspector-header .fr-node-graph-editor__section-title {
    margin-bottom: 0;
}

.fr-node-graph-editor__inspector-toggle {
    width: 24px;
    height: 22px;
    padding: 0;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
    cursor: pointer;
}

.fr-node-graph-editor__inspector-toggle:hover,
.fr-node-graph-editor__inspector-rail:hover {
    background: #2a2a2a;
}

.fr-node-graph-editor__palette {
    border-right: 1px solid #333;
}

.fr-node-graph-editor__inspector {
    border-left: 1px solid #333;
    transition: transform 160ms ease, opacity 160ms ease;
    z-index: 2;
}

.fr-node-graph-editor--inspector-collapsed {
    grid-template-columns: 220px 0 minmax(300px, 1fr) 28px 0;
}

.fr-node-graph-editor--inspector-collapsed .fr-node-graph-editor__inspector {
    transform: translateX(100%);
    opacity: 0;
    pointer-events: none;
}

.fr-node-graph-editor--inspector-collapsed .fr-node-graph-editor__inspector-rail {
    opacity: 1;
    pointer-events: auto;
}

.fr-node-graph-editor--nodes-collapsed.fr-node-graph-editor--inspector-collapsed {
    grid-template-columns: 0 28px minmax(300px, 1fr) 28px 0;
}

.fr-node-graph-editor__canvas-host {
    position: relative;
    min-width: 0;
    min-height: 0;
    background: #161616;
}

.fr-node-graph-editor__canvas {
    display: block;
}

.fr-node-graph-editor__section-title {
    margin: 0 0 8px;
    font-weight: 600;
    color: #fff;
}

.fr-node-graph-editor__palette-search {
    box-sizing: border-box;
    width: 100%;
    margin-bottom: 8px;
    padding: 5px 7px;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
}

.fr-node-graph-editor__empty-state {
    color: #aaa;
}

.fr-node-graph-editor__diagnostics {
    margin-top: 12px;
}


.fr-node-graph-editor__node-list {
    display: grid;
    gap: 6px;
}

.fr-node-graph-editor__node-item {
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

.fr-node-graph-editor__node-item {
    cursor: pointer;
}

.fr-node-graph-editor__node-item:hover {
    background: #222;
    border-color: #666;
}

.fr-node-graph-editor__node-name {
    font-weight: 600;
}

.fr-node-graph-editor__node-type {
    color: #aaa;
    font-size: 11px;
}

.fr-node-graph-editor__field {
    display: grid;
    gap: 3px;
    margin-bottom: 10px;
}

.fr-node-graph-editor__field label {
    color: #aaa;
    font-size: 11px;
    text-transform: uppercase;
}

.fr-node-graph-editor__field code {
    overflow-wrap: anywhere;
}

.fr-node-graph-editor__description {
    color: #ccc;
}

.fr-node-graph-editor__label-input {
    box-sizing: border-box;
    width: 100%;
    padding: 5px 7px;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
}

.fr-node-graph-editor__danger-button {
    width: 100%;
    margin: 4px 0 10px;
    padding: 6px 8px;
    border: 1px solid #7f1d1d;
    background: #3f1212;
    color: #fecaca;
    cursor: pointer;
}

.fr-node-graph-editor__danger-button:hover {
    background: #551818;
}

.fr-node-graph-editor__control {
    margin: 0 0 12px;
    padding: 8px;
    border: 1px solid #3f3f3f;
}

.fr-node-graph-editor__control legend {
    padding: 0 4px;
    color: #fff;
    font-weight: 600;
}

.fr-node-graph-editor__control-row {
    display: grid;
    grid-template-columns: 82px minmax(0, 1fr);
    align-items: center;
    gap: 6px;
    margin: 6px 0;
}

.fr-node-graph-editor__control-row--stacked {
    grid-template-columns: 1fr;
}

.fr-node-graph-editor__control-row span {
    color: #aaa;
    font-size: 11px;
}

.fr-node-graph-editor__control-row input,
.fr-node-graph-editor__control-row select,
.fr-node-graph-editor__control-row textarea {
    box-sizing: border-box;
    width: 100%;
    padding: 4px 6px;
    border: 1px solid #444;
    background: #181818;
    color: #eee;
}

.fr-node-graph-editor__control-row textarea {
    min-height: 60px;
    font-family: monospace;
    resize: vertical;
}

.fr-node-graph-editor__control-row input[type="color"] {
    height: 26px;
    padding: 2px;
}

.fr-node-graph-editor__control-row .fr-node-graph-editor__control-field--invalid {
    border-color: #ef4444;
}

.fr-node-graph-editor__diagnostic {
    margin: 6px 0;
    padding: 7px 8px;
    border: 1px solid #444;
    background: #1b1b1b;
    color: #ddd;
}

.fr-node-graph-editor__diagnostic[data-node-id]:not([data-node-id=""]) {
    cursor: pointer;
}

.fr-node-graph-editor__diagnostic--ok {
    border-color: #14532d;
    background: #102016;
    color: #bbf7d0;
}

.fr-node-graph-editor__diagnostic--error {
    border-color: #7f1d1d;
    background: #2b1111;
    color: #fecaca;
}

.fr-node-graph-editor__diagnostic--warning {
    border-color: #78350f;
    background: #2b1f10;
    color: #fed7aa;
}

.fr-node-graph-editor__diagnostic-code {
    margin-bottom: 2px;
    font-weight: 600;
}

.fr-node-graph-editor__diagnostic-path {
    margin-bottom: 2px;
    color: #aaa;
}

.fr-node-graph-editor__inspector-error {
    padding: 6px;
    border: 1px solid #7f1d1d;
    background: #2b1111;
    color: #fecaca;
    white-space: pre-wrap;
}

.fr-node-graph-editor__inspector-group--params {
    margin-top: 10px;
}

.fr-node-graph-editor__param {
    margin: 0 0 8px 0;
    padding: 8px;
    border: 1px solid #374151;
}

.fr-node-graph-editor__param legend {
    padding: 0 4px;
    font-size: 12px;
    color: #d1d5db;
}

.fr-node-graph-editor__param-description {
    margin: 0 0 6px 0;
    font-size: 11px;
    color: #9ca3af;
}

.fr-node-graph-editor__param-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 72px 24px;
    align-items: center;
    gap: 6px;
    margin-bottom: 5px;
    font-size: 12px;
}

.fr-node-graph-editor__param-input {
    width: 100%;
    box-sizing: border-box;
}

.fr-node-graph-editor__param-array-item-add,
.fr-node-graph-editor__param-row-remove {
    font-size: 11px;
}
`;
            document.head.appendChild(style);
        }
    };

})(OpenSeadragon);
