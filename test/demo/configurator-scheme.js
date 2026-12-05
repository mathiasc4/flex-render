(function() {
    const ShaderConfigurator = OpenSeadragon.FlexRenderer.ShaderConfigurator;

    function countKeys(value) {
        return Object.keys(value || {}).length;
    }

    function render() {
        const model = ShaderConfigurator.compileConfigSchemaModel();
        const defs = model.$defs || {};

        document.getElementById("model-version").textContent = String(model["x-schemaVersion"] || "");
        document.getElementById("shader-count").textContent = String(countKeys(defs.shaderLayers));
        document.getElementById("control-count").textContent = String(countKeys(defs.uiControlEnvelopes));
        document.getElementById("node-count").textContent = String(countKeys(defs.shaderNodes));
        document.getElementById("scheme-output").textContent = JSON.stringify(model, null, 2);
    }

    function init() {
        ShaderConfigurator.setUniqueId("configurator_scheme_demo");
        render();
        document.getElementById("refresh-btn").addEventListener("click", render);
    }

    // This script is injected by the page's boot loader, possibly after `load` has already fired.
    if (document.readyState === "complete") {
        init();
    } else {
        window.addEventListener("load", init);
    }
})();
