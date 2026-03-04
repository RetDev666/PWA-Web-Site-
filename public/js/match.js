// match.js - Pet Tinder Logic

let animalsQueue = [];
let currentCardIndex = 0;

async function initMatch() {
    try {
        const res = await apiFetch('/match/animals');
        if (res && res.ok) {
            animalsQueue = await res.json();
            renderCards();
        }
    } catch (e) {
        console.error('Error fetching animals:', e);
    }
}

function renderCards() {
    const wrapper = document.getElementById('tinder-wrapper');
    const emptyState = document.getElementById('empty-state');

    // Clear existing cards
    const existingCards = wrapper.querySelectorAll('.tinder-card');
    existingCards.forEach(c => c.remove());

    if (!animalsQueue || animalsQueue.length === 0 || currentCardIndex >= animalsQueue.length) {
        emptyState.style.display = 'block';
        return;
    }

    emptyState.style.display = 'none';

    // Render remaining cards in reverse order so the first one is on top
    for (let i = animalsQueue.length - 1; i >= currentCardIndex; i--) {
        const animal = animalsQueue[i];
        const card = createCardEl(animal, i - currentCardIndex);
        wrapper.appendChild(card);

        if (i === currentCardIndex) {
            // Activate the top card
            initCardInteractions(card, animal);
        }
    }
}

function createCardEl(animal, depth) {
    const card = document.createElement('div');
    card.className = 'tinder-card';
    card.dataset.id = animal.id;

    // Stack visual effect
    const scale = Math.max(0, 1 - depth * 0.05);
    const translateY = depth * 15;
    card.style.transform = `scale(${scale}) translateY(${translateY}px)`;
    card.style.zIndex = animalsQueue.length - depth;

    const imgUrl = animal.photo || `https://source.unsplash.com/400x400/?${animal.species === 'cat' ? 'cat' : 'dog'}`;
    const badge = animal.status === 'sos' ? '<span class="badge badge-red" style="position:absolute;top:15px;right:15px;font-size:1rem;z-index:2">🆘 SOS</span>' : '';

    card.innerHTML = `
        ${badge}
        <img src="${imgUrl}" class="tinder-img" alt="${animal.name}">
        <div class="tinder-info">
            <div class="tinder-name">${animal.name || 'Без імені'}</div>
            <div class="tinder-desc">${animal.breed || 'Без породи'}, ${animal.age || '?'}</div>
            
            <div class="tinder-actions">
                <button class="tinder-btn pass-btn" onclick="triggerSwipe('pass')">❌</button>
                <button class="tinder-btn like-btn" onclick="triggerSwipe('like')">❤️</button>
            </div>
        </div>
    `;
    return card;
}

// Global function to trigger swipe from buttons
window.triggerSwipe = function (action) {
    handleSwipe(action);
};

// --- Touch/Pointer interaction physics ---
function initCardInteractions(card, animal) {
    let startX = 0, startY = 0;
    let currentX = 0, currentY = 0;
    let isDragging = false;
    const threshold = 100; // pixels to swipe before registering action

    const handleStart = (e) => {
        if (e.target.closest('button')) return; // Ignore if clicking buttons
        isDragging = true;
        startX = e.clientX || (e.touches && e.touches[0].clientX);
        startY = e.clientY || (e.touches && e.touches[0].clientY);
        card.style.transition = 'none'; // Disable transition for instant drag
    };

    const handleMove = (e) => {
        if (!isDragging) return;
        e.preventDefault(); // Prevent scrolling on mobile
        const x = e.clientX || (e.touches && e.touches[0].clientX);
        const y = e.clientY || (e.touches && e.touches[0].clientY);
        currentX = x - startX;
        currentY = y - startY;

        const rotate = currentX * 0.05; // slight rotation
        card.style.transform = `translate(${currentX}px, ${currentY}px) rotate(${rotate}deg)`;

        // Visual feedback based on direction
        if (currentX > threshold / 2) {
            card.style.boxShadow = '0 0 40px rgba(255, 71, 87, 0.6)'; // like
        } else if (currentX < -threshold / 2) {
            card.style.boxShadow = '0 0 40px rgba(47, 54, 64, 0.4)'; // pass
        } else {
            card.style.boxShadow = '';
        }
    };

    const handleEnd = () => {
        if (!isDragging) return;
        isDragging = false;
        card.style.transition = 'transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275), box-shadow 0.4s ease';
        card.style.boxShadow = '';

        if (currentX > threshold) {
            handleSwipe('like', card); // Swiped right
        } else if (currentX < -threshold) {
            handleSwipe('pass', card); // Swiped left
        } else {
            // Spring back to center
            card.style.transform = `scale(1) translateY(0px) rotate(0deg)`;
        }
        currentX = 0; currentY = 0;
    };

    card.addEventListener('mousedown', handleStart);
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleEnd);

    card.addEventListener('touchstart', handleStart, { passive: false });
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('touchend', handleEnd);
}

async function handleSwipe(action, cardEl = null) {
    if (currentCardIndex >= animalsQueue.length) return;

    const animal = animalsQueue[currentCardIndex];
    const topCard = cardEl || document.querySelector('.tinder-wrapper .tinder-card:last-child');

    if (topCard) {
        // Animate out
        topCard.dataset.state = action;

        // Remove from DOM after animation
        setTimeout(() => {
            topCard.remove();
        }, 300);
    }

    currentCardIndex++;

    // Promote next card to top immediately
    const nextCard = document.querySelector(`.tinder-wrapper .tinder-card:nth-last-child(2)`);
    if (nextCard) {
        nextCard.style.transform = `scale(1) translateY(0px) rotate(0deg)`;
        nextCard.style.transition = 'transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)';
        initCardInteractions(nextCard, animalsQueue[currentCardIndex]);
    } else {
        document.getElementById('empty-state').style.display = 'block';
    }

    // Call API
    try {
        await apiFetch('/match/swipe', {
            method: 'POST',
            body: JSON.stringify({ animal_id: animal.id, action })
        });

        if (action === 'like') {
            // Show cute toast
            const Toast = Swal.mixin({
                toast: true,
                position: 'top-end',
                showConfirmButton: false,
                timer: 1500,
                timerProgressBar: true
            });
            Toast.fire({
                icon: 'success',
                title: 'Метч! ❤️',
                text: 'Збережено в улюблені'
            });
            throwConfetti();
        }
    } catch (e) {
        console.error('API Error:', e);
    }
}

function throwConfetti() {
    // Simple DOM confetti
    const colors = ['#ff4757', '#ffa502', '#2ed573', '#1e90ff'];
    for (let i = 0; i < 30; i++) {
        const conf = document.createElement('div');
        conf.style.position = 'fixed';
        conf.style.width = '8px';
        conf.style.height = '8px';
        conf.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
        conf.style.top = '-10px';
        conf.style.left = Math.random() * window.innerWidth + 'px';
        conf.style.borderRadius = Math.random() > 0.5 ? '50%' : '0';
        conf.style.zIndex = 99999;
        document.body.appendChild(conf);

        const animation = conf.animate([
            { transform: `translate3d(0,0,0) rotate(0deg)`, opacity: 1 },
            { transform: `translate3d(${Math.random() * 200 - 100}px, ${window.innerHeight}px, 0) rotate(${Math.random() * 720}deg)`, opacity: 0 }
        ], {
            duration: 1000 + Math.random() * 1000,
            easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)'
        });

        animation.onfinish = () => conf.remove();
    }
}
