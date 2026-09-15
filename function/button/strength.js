const STRENGTH_NAMES = ['太平','升平','衰亂'];
let strengthChangePending = false;

function setStrengthButtonsBusy(busy){
    document.querySelectorAll('.strength_title').forEach(element => {
        element.disabled = busy;
        if (busy) element.setAttribute('aria-busy', 'true');
        else element.removeAttribute('aria-busy');
    });
}

async function refreshStrengthPanels(nextStrength){
    const skillUrl = endpoints.skill(String(nextStrength));
    const [characterData, skillData] = await Promise.all([
        fetchJsonCached(endpoints.character()),
        fetchJsonCached(skillUrl, { cache: 'reload' })
    ]);

    localStorage.setItem('strength', nextStrength);
    window.check_strength();
    window.CharacterReplace(characterData || [], skillData || []);
    window.CharacterSkillReplace(characterData || [], skillData || []);

    const roots = [
        document.querySelector('.standardCharactersBlock'),
        document.querySelector('.standardCharacterSkillsBlock')
    ].filter(Boolean);
    await Promise.all(roots.map(async root => {
        await Promise.resolve(window.decompress?.('base/compression.json', root)).catch(()=>{});
        await Promise.resolve(window.runTextReplacers?.(root, { observe: false, passes: 2 })).catch(()=>{});
    }));
    try { window.filterParagraphs?.(); } catch(_) {}
    try { window.filterSkills?.(); } catch(_) {}
    window.dispatchEvent(new CustomEvent('strength:changed', { detail: { strength: nextStrength } }));
}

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
window.change_strength = async function change_strength(){
    if (strengthChangePending) return;
    const cur = Number(localStorage.getItem('strength')) || 0;
    const next = (cur + 1) % 3;
    strengthChangePending = true;
    setStrengthButtonsBusy(true);
    try {
        await refreshStrengthPanels(next);
    } catch(error) {
        localStorage.setItem('strength', cur);
        window.check_strength();
        window.showToast?.(window.t?.('workspace.eraSwitchFailed') || '纪元数据更新失败', 'error');
        try { console.error('[strength] refresh failed', error); } catch(_) {}
    } finally {
        strengthChangePending = false;
        setStrengthButtonsBusy(false);
    }
};
