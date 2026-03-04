// realtime.js
document.addEventListener('DOMContentLoaded', () => {
    // Initialize Socket.io only if included
    if (typeof io !== 'undefined') {
        const socket = io();

        // Listen for new animals
        socket.on('new_animal', (animal) => {
            // Check if we are on animals or dashboard page
            const animalsGrid = document.getElementById('animals-grid') ||
                document.getElementById('recent-animals-grid');

            if (animalsGrid && !animalsGrid.innerHTML.includes('skeleton')) {
                // Remove empty state if present
                const emptyState = animalsGrid.querySelector('.empty-state');
                if (emptyState) emptyState.remove();

                const newCardHTML = `
                <div class="animal-card animate-scaleIn" style="border:2px solid var(--secondary)">
                  ${animal.photo ? `<img src="${animal.photo}" alt="${animal.name}" class="animal-card-img" onclick="openLightbox('${animal.photo}')" style="cursor:zoom-in">`
                        : `<div class="animal-card-img-placeholder">${getSpeciesIcon(animal.species)}</div>`}
                  <div class="animal-card-body">
                    <div class="animal-card-name">${animal.name || 'Безіменна'}</div>
                    <div class="animal-card-meta">${animal.breed || animal.species} • ${animal.location || '—'}</div>
                    <span class="badge ${getStatusBadgeClass(animal.status)}">${getStatusName(animal.status)}</span>
                  </div>
                </div>`;

                animalsGrid.insertAdjacentHTML('afterbegin', newCardHTML);
            }
        });

        // Listen for SOS alerts
        socket.on('sos_alert', (animal) => {
            if (typeof showToast === 'function') {
                showToast(`🚨 НОВИЙ SOS: ${animal.location || 'Невідомо'}!`, 'error');
            }
        });

        // Listen for animal updates
        socket.on('animal_updated', (animal) => {
            if (typeof loadAnimals === 'function') loadAnimals(); // Refreshes list if function exists
        });
    }
});
