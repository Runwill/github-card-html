const STRENGTH_NAMES = ['太平','升平','衰亂'];
window.check_strength = function check_strength(){
    document.querySelectorAll('.strength_title').forEach(
        element => {
            const label = STRENGTH_NAMES[Number(localStorage.getItem('strength')) || 0];
            element.replaceChildren(...Array.from(label, character => {
                const glyph = document.createElement('span');
                glyph.className = 'strength_title__glyph';
                glyph.textContent = character;
                return glyph;
            }));
        }
    )
};
window.change_strength = function change_strength(){
    const cur = Number(localStorage.getItem('strength')) || 0;
    localStorage.setItem('strength', (cur + 1) % 3);
    location.reload();
};
