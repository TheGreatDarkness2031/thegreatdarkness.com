/* SURVIVAL engine: seasons (filled in by the seasons build). apply(sc, season)
   changes a scenario copy in place. window.SURVIVAL.seasons / require(). */
(function (root) {
  "use strict";
  var LIST = {};
  function apply(sc, season) { var s = LIST[season]; if (s && s.apply) s.apply(sc); }
  var api = { LIST: LIST, apply: apply };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.SURVIVAL = root.SURVIVAL || {}; root.SURVIVAL.seasons = api; }
})(this);
