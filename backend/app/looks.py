"""Illustration looks a reader can pick for a new book, besides the one suggested from its text."""

PRESETS = [
    {"id": "starry", "image": "/looks/starry.jpg", "name": "Starry night oil", "hint": "Swirling brushwork, deep blue and gold",
     "art_style": "post-impressionist oil painting, swirling thick brushstrokes, deep blues and glowing gold light",
     "palette": ["#0a1a48", "#2552a6", "#f4c430"]},
    {"id": "watercolour", "image": "/looks/watercolour.jpg", "name": "Storybook watercolour", "hint": "Soft washes for bedtime tales",
     "art_style": "soft storybook watercolour and gouache, gentle washes, visible paper grain, warm light",
     "palette": ["#f6e7cf", "#9cc5c9", "#e8a07a"]},
    {"id": "film", "image": "/looks/film.jpg", "name": "Cinematic film still", "hint": "Photoreal, like a frame from a movie",
     "art_style": "photorealistic cinematic film still, 35mm lens, natural light, shallow depth of field, filmic colour grade",
     "palette": ["#1b2433", "#c58b4c", "#6f8fa6"]},
    {"id": "photo", "image": "/looks/photo.jpg", "name": "Documentary photo", "hint": "Candid, true to life",
     "art_style": "candid documentary photography, natural light, true-to-life detail, gentle film grain",
     "palette": ["#3b3a36", "#a89f8f", "#e9e4da"]},
    {"id": "animation", "image": "/looks/animation.jpg", "name": "Hand-painted animation", "hint": "Lush painted skies, soft cel shading",
     "art_style": "hand-painted animated film style, lush painted backgrounds, soft cel shading, luminous skies",
     "palette": ["#7ec4e0", "#f7d488", "#5c9e5a"]},
    {"id": "ink", "image": "/looks/ink.jpg", "name": "Pen and ink", "hint": "Fine linework with a light tint",
     "art_style": "detailed pen and ink illustration with a light watercolour tint, fine cross-hatching",
     "palette": ["#f3ecdf", "#2b2b2b", "#b5654a"]},
    {"id": "render", "image": "/looks/render.jpg", "name": "Soft 3D", "hint": "Warm, clay-like 3D render",
     "art_style": "soft stylised 3D render, warm global illumination, rounded clay-like materials",
     "palette": ["#f2b5a0", "#8ec6c5", "#fbe3a1"]},
    {"id": "engraving", "image": "/looks/engraving.jpg", "name": "Vintage engraving", "hint": "Copperplate lines on old paper",
     "art_style": "19th-century copperplate engraving, fine line work, sepia ink on aged paper",
     "palette": ["#efe3c8", "#6b4f33", "#2a2018"]},
    {"id": "graphic", "image": "/looks/graphic.jpg", "name": "Graphic novel", "hint": "Bold inks and dramatic shadow",
     "art_style": "bold graphic novel art, heavy inked outlines, dramatic shadows, flat rich colour",
     "palette": ["#141414", "#d6402f", "#f1c232"]},
]

BY_ID = {p["id"]: p for p in PRESETS}

# One scene painted in every look, so the previews show the style rather than the subject.
PREVIEW_SCENE = (
    "An old stone lighthouse on a cliff above a wide sea at dusk, a small figure with a glowing "
    "lantern walking a winding path towards it, a few birds in the sky"
)
