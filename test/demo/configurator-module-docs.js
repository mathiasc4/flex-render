(function() {
    const ShaderConfigurator = OpenSeadragon.FlexRenderer.ShaderConfigurator;

    const MODULAR_EXAMPLE_KEY = "__modular_example__";

    let docsModel = null;
    let schemaModel = null;
    let selectedNodeType = null;
    let selectedGraphKey = null;

    function escapeHtml(value) {
        return String(value === undefined || value === null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function stringify(value) {
        return JSON.stringify(value === undefined ? null : value, null, 2);
    }

    function updateText(id, value) {
        const node = document.getElementById(id);
        if (node) {
            node.textContent = String(value);
        }
    }

    function formatConditions(conditions) {
        return (conditions || []).join(" && ");
    }

    // region Docs model access
    function getNodeClasses() {
        return Array.isArray(docsModel && docsModel.nodeClasses) ? docsModel.nodeClasses : [];
    }

    function getVisibleNodeClasses() {
        const search = document.getElementById("node-search");
        const query = (search && search.value || "").toLowerCase().trim();

        return getNodeClasses()
            .filter(nodeDoc => {
                if (!query) {
                    return true;
                }

                return `${nodeDoc.name} ${nodeDoc.type} ${nodeDoc.description || ""}`
                    .toLowerCase()
                    .includes(query);
            })
            .sort((a, b) => a.name.localeCompare(b.name));
    }

    function getSelectedNodeClass() {
        return getNodeClasses().find(nodeDoc => nodeDoc.type === selectedNodeType) || getVisibleNodeClasses()[0] || null;
    }

    function getSchemaDefs() {
        return (schemaModel && schemaModel.$defs) || {};
    }
    // endregion

    // region Node class rendering
    function renderParamTable(params) {
        if (!Array.isArray(params) || !params.length) {
            return `
<div class="section">
    <h3>Params</h3>
    <p>No params declared.</p>
</div>`;
        }

        return `
<div class="section">
    <h3>Params</h3>
    <table>
        <thead>
            <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Default</th>
                <th>Constraints</th>
                <th>Description</th>
            </tr>
        </thead>
        <tbody>
            ${params.map(param => `
            <tr>
                <td><code>${escapeHtml(param.name)}</code></td>
                <td><code>${escapeHtml(param.type)}</code></td>
                <td>${param.required ? `<span class="badge badge-warning">required</span>` : `<code>${escapeHtml(JSON.stringify(param.default))}</code>`}</td>
                <td>${(param.constraints || []).map(c => `<div>${escapeHtml(c)}</div>`).join("")}</td>
                <td>${escapeHtml([param.title, param.description].filter(Boolean).join(" — "))}</td>
            </tr>`).join("")}
        </tbody>
    </table>
</div>`;
    }

    function renderPortTypes(types) {
        if (!Array.isArray(types) || !types.length) {
            return `<code>unknown</code>`;
        }

        return `
<span class="port-types">
    ${types.map(typeDoc => {
        const conditions = formatConditions(typeDoc.conditions);
        return `<span><code>${escapeHtml(typeDoc.type)}</code>` +
            (conditions ? ` <span class="muted">if ${escapeHtml(conditions)}</span>` : "") +
            (typeDoc.description ? ` <span class="muted">${escapeHtml(typeDoc.description)}</span>` : "") +
            `</span>`;
    }).join("")}
</span>`;
    }

    const PORT_SOURCE_NOTES = {
        none: "This node has no {direction}.",
        defaults: "No port docs declared; the ports below are resolved with default params and may differ for other params.",
        unknown: "No port docs declared; the {direction} depend on params."
    };

    /**
     * @param {string} title - "Inputs" or "Outputs".
     * @param {{source: string, variants: Array<object>}} ports - Docs-model port descriptor.
     */
    function renderPorts(title, ports) {
        const source = ports && ports.source;
        const variants = (ports && Array.isArray(ports.variants)) ? ports.variants : [];
        const note = PORT_SOURCE_NOTES[source];

        const showVariantHeaders = variants.length > 1 || variants.some(variant => (variant.conditions || []).length);

        const variantsMarkup = variants.map(variant => {
            const conditions = formatConditions(variant.conditions);

            return `
<div class="variant">
    ${showVariantHeaders ? `
    <div class="variant-head">
        <span class="badge">${conditions ? "when" : "always"}</span>
        ${conditions ? `<code>${escapeHtml(conditions)}</code>` : ""}
    </div>` : ""}
    ${(variant.ports || []).length ? `
    <table>
        <thead>
            <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Description</th>
            </tr>
        </thead>
        <tbody>
            ${variant.ports.map(port => `
            <tr>
                <td><code>${escapeHtml(port.name)}</code></td>
                <td>${renderPortTypes(port.types)}</td>
                <td>${escapeHtml(port.description || "")}</td>
            </tr>`).join("")}
        </tbody>
    </table>` : `<p>No ports in this shape.</p>`}
</div>`;
        }).join("");

        return `
<div class="section">
    <h3>${escapeHtml(title)}</h3>
    ${note ? `<p>${escapeHtml(note.replace("{direction}", title.toLowerCase()))}</p>` : ""}
    ${variantsMarkup}
</div>`;
    }

    function renderControlTable(controls) {
        if (!Array.isArray(controls) || !controls.length) {
            return `
<div class="section">
    <h3>Controls</h3>
    <p>No node-local controls declared.</p>
</div>`;
        }

        return `
<div class="section">
    <h3>Controls</h3>
    <p>Configured per node instance under <code>nodes[id].controls</code>.</p>
    <table>
        <thead>
            <tr>
                <th>Name</th>
                <th>Supported UI types</th>
                <th>Default / required metadata</th>
            </tr>
        </thead>
        <tbody>
            ${controls.map(control => `
            <tr>
                <td><code>${escapeHtml(control.name)}</code></td>
                <td>${escapeHtml((control.supportedTypes || []).join(", "))}</td>
                <td><pre class="inline-pre">${escapeHtml(stringify({
                    default: control.default,
                    required: control.required
                }))}</pre></td>
            </tr>`).join("")}
        </tbody>
    </table>
</div>`;
    }

    function renderClassDocs(nodeDoc) {
        const classDocs = nodeDoc && nodeDoc.classDocs;
        if (!classDocs) {
            return "";
        }

        return `
<details>
    <summary>Class docs</summary>
    <div class="details-content">
        <pre>${escapeHtml(stringify(classDocs))}</pre>
    </div>
</details>`;
    }

    function renderNodeList() {
        const list = document.getElementById("node-list");
        const nodeClasses = getVisibleNodeClasses();

        if (!selectedNodeType && nodeClasses.length) {
            selectedNodeType = nodeClasses[0].type;
        }

        list.innerHTML = nodeClasses.map(nodeDoc => `
<button class="node-button ${nodeDoc.type === selectedNodeType ? "active" : ""}" type="button" data-node-type="${escapeHtml(nodeDoc.type)}">
    <span class="node-name">${escapeHtml(nodeDoc.name)}</span>
    <span class="node-type">${escapeHtml(nodeDoc.type)}</span>
</button>`).join("") || `<p>No nodes match the filter.</p>`;
    }

    function renderSelectedNodeClass() {
        const host = document.getElementById("node-details");
        const nodeDoc = getSelectedNodeClass();

        if (!nodeDoc) {
            host.innerHTML = "<p>No shader node documentation entries are available. Are the node classes registered?</p>";
            updateText("node-schema-output", "No node selected.");
            return;
        }

        selectedNodeType = nodeDoc.type;

        host.innerHTML = `
<div class="section">
    <span class="badge">${escapeHtml(nodeDoc.type)}</span>
    <h3>${escapeHtml(nodeDoc.name)}</h3>
    <p>${escapeHtml(nodeDoc.description || "No description provided.")}</p>
</div>

${renderParamTable(nodeDoc.params)}
${renderPorts("Inputs", nodeDoc.inputs)}
${renderPorts("Outputs", nodeDoc.outputs)}
${renderControlTable(nodeDoc.controls)}
${renderClassDocs(nodeDoc)}
`;

        const schema = getSchemaDefs().shaderNodes && getSchemaDefs().shaderNodes[nodeDoc.type];

        updateText("node-schema-output", schema ? stringify(schema) : "No schema entry for this node type.");
    }
    // endregion

    // region Graph examples
    /**
     * Graph configs to show: the `modular` ShaderLayer example (when that layer is registered)
     * followed by every registered graph config template.
     *
     * @returns {Array<{key: string, label: string, graph: object}>}
     */
    function collectGraphExamples() {
        const examples = [];

        const modularShader = docsModel &&
            Array.isArray(docsModel.shaders) &&
            docsModel.shaders.find(shader => shader.type === "modular");
        const modularGraph = modularShader &&
            modularShader.exampleParams &&
            modularShader.exampleParams.graph;

        if (modularGraph) {
            examples.push({
                key: MODULAR_EXAMPLE_KEY,
                label: "modular layer example",
                graph: modularGraph
            });
        }

        const Templates = OpenSeadragon.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry;

        if (Templates && typeof Templates.availableKeys === "function") {
            for (const key of Templates.availableKeys()) {
                examples.push({
                    key: key,
                    label: `template: ${key}`,
                    graph: Templates.get(key)
                });
            }
        }

        return examples;
    }

    /**
     * Flattens a DiagnosticBag (or an array of diagnostics) into plain entries, including the
     * nested `details.paramDiagnostics` bags that node param validation reports.
     */
    function diagnosticsToArray(bag) {
        if (!bag) {
            return [];
        }

        let items;

        if (Array.isArray(bag)) {
            items = bag;
        } else if (typeof bag[Symbol.iterator] === "function") {
            items = Array.from(bag);
        } else {
            items = bag.diagnostics || bag.items || [];
        }

        const out = [];

        for (const item of items) {
            if (!item) {
                continue;
            }

            out.push(item);

            const nested = item.details && item.details.paramDiagnostics;
            if (nested) {
                out.push(...diagnosticsToArray(nested).map(child => Object.assign({}, child, { nested: true })));
            }
        }

        return out;
    }

    function analyzeGraph(graph) {
        const Graph = OpenSeadragon.FlexRenderer.ShaderNodeGraph;

        if (!Graph || typeof Graph.analyzeConfig !== "function") {
            return { status: "unavailable", diagnostics: [] };
        }

        try {
            const { diagnostics } = Graph.analyzeConfig(graph);
            return {
                status: diagnostics.hasErrors ? "errors" : "ok",
                diagnostics: diagnosticsToArray(diagnostics)
            };
        } catch (error) {
            return {
                status: "threw",
                diagnostics: [{ severity: "error", code: "analysis-threw", message: String(error && error.message || error) }]
            };
        }
    }

    let graphValidator;  // undefined = not built yet, null = unavailable

    function getGraphSchemaValidator() {
        if (graphValidator !== undefined) {
            return graphValidator;
        }

        graphValidator = null;

        if (!schemaModel || !getSchemaDefs().shaderNodeGraph || typeof ShaderConfigurator._createSchemaAjv !== "function") {
            return graphValidator;
        }

        try {
            const ajv = ShaderConfigurator._createSchemaAjv();
            ajv.addSchema(schemaModel);
            graphValidator = ajv.compile({ $ref: `${schemaModel.$id}#/$defs/shaderNodeGraph` });
        } catch (error) {
            console.warn("Could not compile the shaderNodeGraph schema for the docs demo.", error);
        }

        return graphValidator;
    }

    function validateGraphSchema(graph) {
        const validate = getGraphSchemaValidator();

        if (!validate) {
            return { status: "unavailable", errors: [] };
        }

        const valid = validate(graph);
        return {
            status: valid ? "ok" : "errors",
            errors: valid ? [] : (validate.errors || []).map(error => ({
                path: error.instancePath || "/",
                message: error.message || "",
                params: error.params
            }))
        };
    }

    const STATUS_LABELS = {
        ok: "valid",
        errors: "invalid",
        threw: "analysis threw",
        unavailable: "unavailable"
    };

    function renderStatus(label, status) {
        return `<span class="status status-${escapeHtml(status)}">${escapeHtml(label)}: ${escapeHtml(STATUS_LABELS[status] || status)}</span>`;
    }

    function renderGraphExampleOptions(examples) {
        const select = document.getElementById("graph-example-select");

        if (!examples.some(example => example.key === selectedGraphKey)) {
            selectedGraphKey = examples.length ? examples[0].key : null;
        }

        select.innerHTML = examples.map(example => `
<option value="${escapeHtml(example.key)}" ${example.key === selectedGraphKey ? "selected" : ""}>${escapeHtml(example.label)}</option>`).join("");
        select.disabled = !examples.length;
    }

    function renderGraphExample() {
        const examples = collectGraphExamples();
        renderGraphExampleOptions(examples);

        const example = examples.find(entry => entry.key === selectedGraphKey);
        const checks = document.getElementById("graph-example-checks");

        if (!example) {
            updateText("graph-example-output", "No graph examples found (no modular layer example and no registered templates).");
            checks.innerHTML = "";
            return;
        }

        updateText("graph-example-output", stringify(example.graph));

        const analysis = analyzeGraph(example.graph);
        const schema = validateGraphSchema(example.graph);

        const analysisRows = analysis.diagnostics.map(d => `
<li class="diag diag-${escapeHtml(d.severity)}${d.nested ? " diag-nested" : ""}">
    <code>${escapeHtml(d.severity)}</code> <code>${escapeHtml(d.code)}</code> ${escapeHtml(d.message)}
</li>`).join("");

        const schemaRows = schema.errors.map(e => `
<li class="diag diag-error">
    <code>${escapeHtml(e.path)}</code> ${escapeHtml(e.message)}${e.params ? ` <span class="muted">${escapeHtml(JSON.stringify(e.params))}</span>` : ""}
</li>`).join("");

        checks.innerHTML = `
<div class="status-row">
    ${renderStatus("ShaderNodeGraph.analyzeConfig", analysis.status)}
    ${renderStatus("$defs.shaderNodeGraph", schema.status)}
</div>
${analysisRows ? `<ul class="diag-list">${analysisRows}</ul>` : ""}
${schemaRows ? `<ul class="diag-list">${schemaRows}</ul>` : ""}`;
    }
    // endregion

    function renderSummary() {
        const shaderCount = Array.isArray(docsModel && docsModel.shaders) ? docsModel.shaders.length : 0;
        const defs = getSchemaDefs();

        updateText("docs-version", docsModel && docsModel.version ? docsModel.version : "-");
        updateText("shader-count", shaderCount);
        updateText("node-count", getNodeClasses().length);
        updateText("graph-schema-status", defs.shaderNodeGraph ? `yes (${Object.keys(defs.shaderNodes || {}).length} node types)` : "no");
    }

    function render() {
        docsModel = ShaderConfigurator.compileDocsModel();

        try {
            schemaModel = ShaderConfigurator.compileConfigSchemaModel();
        } catch (error) {
            console.warn("Could not compile config schema for docs demo.", error);
            schemaModel = null;
        }

        graphValidator = undefined;
        selectedNodeType = null;

        renderSummary();
        renderNodeList();
        renderSelectedNodeClass();
        renderGraphExample();
    }

    function init() {
        ShaderConfigurator.setUniqueId("configurator_docs_demo");

        document.getElementById("refresh-btn").addEventListener("click", render);
        document.getElementById("node-search").addEventListener("input", () => {
            renderNodeList();
        });
        document.getElementById("node-list").addEventListener("click", event => {
            const button = event.target.closest("[data-node-type]");
            if (!button) {
                return;
            }

            selectedNodeType = button.getAttribute("data-node-type");
            renderNodeList();
            renderSelectedNodeClass();
        });
        document.getElementById("graph-example-select").addEventListener("change", event => {
            selectedGraphKey = event.target.value;
            renderGraphExample();
        });

        render();
    }

    // This script is injected by the page's boot loader, possibly after `load` has already fired.
    if (document.readyState === "complete") {
        init();
    } else {
        window.addEventListener("load", init);
    }
})();
