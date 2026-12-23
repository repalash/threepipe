/** The file and catalog name of a preset: lower case ASCII words joined by dashes ("Cat's Whiskers Tree" → cats-whiskers-tree) */
export const slugOf = name => name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
