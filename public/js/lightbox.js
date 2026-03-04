// lightbox.js
document.addEventListener('DOMContentLoaded', () => {
    // Inject lightbox HTML structure if not present
    if (!document.getElementById('lightbox-overlay')) {
        const overlay = document.createElement('div');
        overlay.id = 'lightbox-overlay';
        overlay.className = 'lightbox-overlay';
        overlay.innerHTML = `
            <div class="lightbox-content">
                <button class="lightbox-close" id="lightbox-close">&times;</button>
                <img src="" alt="Gallery Image" class="lightbox-img" id="lightbox-img">
            </div>
        `;
        document.body.appendChild(overlay);

        const closeBtn = document.getElementById('lightbox-close');

        const closeLightbox = () => {
            overlay.classList.remove('open');
            setTimeout(() => { document.getElementById('lightbox-img').src = ''; }, 300);
        };

        closeBtn.addEventListener('click', closeLightbox);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closeLightbox();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && overlay.classList.contains('open')) closeLightbox();
        });
    }

    // Global function to open lightbox
    window.openLightbox = function (imageSrc) {
        if (!imageSrc || imageSrc.includes('placeholder')) return;
        const img = document.getElementById('lightbox-img');
        const overlay = document.getElementById('lightbox-overlay');
        img.src = imageSrc;
        overlay.classList.add('open');
    };
});
