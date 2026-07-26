window.Game = window.Game || {};
window.Game.Utils = window.Game.Utils || {};

function shuffle(array) {
    let currentIndex = array.length;
    while (currentIndex != 0) {
        let randomIndex = Math.floor(Math.random() * currentIndex);
        currentIndex--;
        [array[currentIndex], array[randomIndex]] = [array[randomIndex], array[currentIndex]];
    }
}

/** DOM helper */
var byId = function(id) { return document.getElementById(id); };
function bind(id, event, handler) {
    const el = byId(id);
    if (el) el.addEventListener(event, handler);
    return el;
}

window.Game.Utils.shuffle = shuffle;
window.Game.Utils.byId = byId;
window.Game.Utils.bind = bind;
