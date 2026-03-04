// theme-toggle.js
document.addEventListener('DOMContentLoaded', () => {
    const savedTheme = localStorage.getItem('lapa-theme');
    // Default to dark if not set, or set to light if saved
    if (savedTheme === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
    }

    // Attach click listener to any theme toggle buttons
    const toggleBtns = document.querySelectorAll('.theme-toggle-btn');
    toggleBtns.forEach(btn => {
        // Initial icon
        btn.textContent = document.documentElement.getAttribute('data-theme') === 'light' ? '🌙' : '☀️';

        btn.addEventListener('click', () => {
            const currentTheme = document.documentElement.getAttribute('data-theme');
            const newTheme = currentTheme === 'light' ? 'dark' : 'light';

            if (newTheme === 'light') {
                document.documentElement.setAttribute('data-theme', 'light');
                localStorage.setItem('lapa-theme', 'light');
            } else {
                document.documentElement.removeAttribute('data-theme');
                localStorage.setItem('lapa-theme', 'dark');
            }

            // Update all toggle buttons
            toggleBtns.forEach(b => {
                b.textContent = newTheme === 'light' ? '🌙' : '☀️';
            });
        });
    });
});
