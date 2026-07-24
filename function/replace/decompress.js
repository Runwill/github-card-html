window.decompress = function decompress(path, paragraphs = document){
    return fetchJsonCached(path).then(compression => {
        for (var pass = 0; pass < 3; pass++){
            var changed = false
            for (var i in compression){
                $(paragraphs).find(compression[i].name).each(function() {
                    if (this.dataset.compressionProcessed === 'true') return
                    $(this).html(compression[i].pre + $(this).html() + compression[i].suf)
                    this.dataset.compressionProcessed = 'true'
                    changed = true
                })
            }
            if (!changed) break
        }
    })
};
