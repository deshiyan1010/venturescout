const mainContainer = document.getElementById('mainContainer');
const cardContainer = document.getElementById('cardContainer');
const greenTick = document.getElementById('greenTick');
const redCross = document.getElementById('redCross');
const noCardsMessage = document.getElementById('noCardsMessage');
const overlayLineLeft = document.getElementById('overlayLineLeft');
const overlayLineRight = document.getElementById('overlayLineRight');
const progressIndicator = document.getElementById('progressIndicator');
const progressDisplay = document.getElementById('progressDisplay');
const seenCardsCount = document.getElementById('seenCardsCount');
const totalCardsCount = document.getElementById('totalCardsCount');
const progressLoading = document.getElementById('progressLoading');
const progressBar = document.getElementById('progressBar');

// Firebase Initialization
const firebaseConfig = {
apiKey: "AIzaSyBogtskvuDaWW673Q7Yn0sR3eZAXw-T8xk",
authDomain: "yc-list.firebaseapp.com",
projectId: "yc-list",
storageBucket: "yc-list.firebasestorage.app",
messagingSenderId: "24655848319",
appId: "1:24655848319:web:a116e8720e8b56e5f7b04a"
};

firebase.initializeApp(firebaseConfig);
const analytics = firebase.analytics(); // Initialize Firebase Analytics
const auth = firebase.auth();
const db = firebase.firestore(); // Initialize Firestore

// Log page view with location
async function logPageViewWithLocation() {
    let locationData = {};
    try {
        const response = await fetch('https://ipapi.co/json/');
        if (response.ok) {
            const data = await response.json();
            locationData = {
                city: data.city,
                region: data.region,
                country: data.country_name,
                ip: data.ip
            };
        }
    } catch (error) {
        console.error("Error fetching location data:", error);
    }
    analytics.logEvent('page_view', locationData);
    console.log('Page view logged with location:', locationData);
}

// Call the function when the page loads
logPageViewWithLocation();

function formatTag(tag) {
return tag.replace(/-/g, ' ').split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

function normalizeTagForFiltering(tag) {
    return tag.toLowerCase().replace(/\s/g, '-');
}

let companiesData = []; // This will now be populated from the Cloud Function
let currentCardIndex = 0; // Start at the first card
const loadedCards = new Map(); // Map to store loaded card elements by their index

let isDragging = false;
let dragStartX, dragStartY; // Mouse/Touch position at start of drag
let currentDeltaX, currentDeltaY; // Current displacement from start of drag

const swipeThreshold = 200; // Min pixels to move for a swipe to be considered complete
const animationDuration = '0.3s'; // CSS animation duration for spring-back/swipe-off
const showDebugLines = false; // Set to true to show debug lines

function showSwipeIcon(iconElement, duration = 2000) {
iconElement.classList.add('show');
setTimeout(() => {
    iconElement.classList.remove('show');
    iconElement.classList.add('hide');
    iconElement.addEventListener('transitionend', () => {
    iconElement.classList.remove('hide'); // Reset for next use
    }, { once: true });
}, duration);
}

function createCardElement(data, index) {
const cardDiv = document.createElement('div');
cardDiv.id = `card-${index}`; /* Use index for ID to match currentCardIndex */
cardDiv.classList.add('p-4', '@container', 'absolute', 'w-[95vw]', 'h-[85vh]', 'shadow-lg', 'bg-gray-100', 'card');
cardDiv.style.position = 'absolute'; // Ensure absolute positioning
cardDiv.style.cursor = 'grab';
cardDiv.style.left = '50%';
cardDiv.style.top = '45%'; /* Moved up */
cardDiv.style.transform = 'translate(-50%, -50%)'; // Center the card
cardDiv.style.zIndex = 1000 - index; // Stack cards with higher index lower z-index

cardDiv.innerHTML = `
    <div class="relative flex flex-col rounded-xl h-full p-6">
    <div class="flex flex-row justify-between items-start w-full mb-4">
        <div class="flex flex-col">
        <a href="${data.href}" target="_blank" class="text-gray-900 text-3xl font-bold leading-tight tracking-[-0.015em] hover:underline mb-2">${data.company_name}</a>
        <p class="text-gray-600 text-sm font-normal leading-normal mb-2">${data.founded}</p>
        <p class="text-gray-600 text-sm font-normal leading-normal mb-2">${data.location}</p>
        </div>
        <div
        class="w-24 h-24 flex-shrink-0 bg-center bg-no-repeat bg-cover rounded-xl shadow-md"
        style='background-image: url("${data.image_src}");'
        ></div>
    </div>
    <div class="flex flex-row gap-2 mb-4">
        <div class="yc-tw-Pill rounded-sm bg-[#E6E4DC] uppercase tracking-widest px-3 py-[3px] text-[12px] font-thin undefined inline-flex items-center w-fit">
            <div class="flex flex-row items-center gap-[6px]">
            <svg viewBox="0 0 320 320" xmlns="http://www.w3.org/2000/svg" class="inline-block h-3 w-3 text-[#E36D34]" width="1.25em" height="1.25em"><title>Y Combinator Logo</title><g stroke="none" stroke-width="1" fill="none" fill-rule="evenodd"><g><polygon fill="#F05F22" points="0 320 320 320 320 0 0 0"></polygon><polygon fill="#FFFFFF" points="173 175.8652 173 247.0002 146 247.0002 146 175.8652 77.086 73.0002 110 73.0002 159.628 148.9972 209 73.0002 241.914 73.0002"></polygon></g></g></svg>
            <span>${data.batch}</span>
            </div>
        </div>
        <p class="bg-gray-200 text-gray-700 text-xs font-medium px-3 py-1 inline-flex items-center w-fit">
            ${data.status === 'Active' || data.status === 'Acquired' || data.status === 'Public' ? 
            `<span class="inline-block w-3 h-3 bg-green-500 rounded-full mr-2"></span>` : 
            `<span class="inline-block w-3 h-3 bg-red-500 rounded-full mr-2"></span>`
            }
            ${data.status}
        </p>
    </div>
    <div class="flex flex-wrap gap-2 mb-2">
        ${data.tags.map(tag => `<span class="bg-gray-200 text-gray-700 text-xs font-medium px-3 py-1">${formatTag(tag)}</span>`).join('')}
    </div>
    <div class="flex flex-wrap gap-2 mb-6">
        ${data.industries.map(industry => `<span class="bg-blue-200 text-blue-700 text-xs font-medium px-3 py-1">${industry.toUpperCase()}</span>`).join('')}
    </div>
    <p class="text-gray-900 text-xl font-bold leading-tight tracking-[-0.015em] mb-2">${data.description}</p>
    <div id="longDescriptionScrollContainer" style="overflow-y: auto; max-height: 600px;">
        <p class="text-gray-600 text-sm font-normal leading-normal whitespace-pre-wrap">${data.long_description}</p>
    </div>
    </div>
    <!-- Scroll Buttons -->
    <button class="scroll-button scroll-up-button hidden absolute bottom-20 right-4 bg-white hover:bg-gray-100 text-gray-800 rounded-full p-3 shadow-lg" style="z-index: 99999;">
    <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7"></path></svg>
    </button>
    <button class="scroll-button scroll-down-button hidden absolute bottom-4 right-4 bg-white hover:bg-gray-100 text-gray-800 rounded-full p-3 shadow-lg" style="z-index: 99999;">
    <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
    </button>
`;

// Add event listeners to the new card
cardDiv.addEventListener('mousedown', (e) => {
    e.preventDefault();
    startDrag(cardDiv, e.clientX, e.clientY);
});
cardDiv.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
    startDrag(cardDiv, e.touches[0].clientX, e.touches[0].clientY);
    }
}, { passive: true });

// Add scroll button event listeners
const scrollUpButton = cardDiv.querySelector('.scroll-up-button');
const scrollDownButton = cardDiv.querySelector('.scroll-down-button');
const longDescriptionScrollContainer = cardDiv.querySelector('#longDescriptionScrollContainer');

if (scrollUpButton) {
    scrollUpButton.addEventListener('click', () => {
    if (longDescriptionScrollContainer) {
        longDescriptionScrollContainer.scrollBy({ top: -100, behavior: 'smooth' });
    }
    });
}

if (scrollDownButton) {
    scrollDownButton.addEventListener('click', () => {
    if (longDescriptionScrollContainer) {
        longDescriptionScrollContainer.scrollBy({ top: 100, behavior: 'smooth' });
    }
    });
}

// Initial visibility check for scroll buttons
longDescriptionScrollContainer.addEventListener('scroll', () => updateScrollButtonsVisibility(cardDiv));
setTimeout(() => updateScrollButtonsVisibility(cardDiv), 0); // Ensure content is rendered before checking overflow

return cardDiv;
}

function updateCardVisibility() {
    loadedCards.forEach((card, index) => {
        card.classList.remove('active', 'next', 'hidden');
        if (index === currentCardIndex) {
            card.classList.add('active');
            card.style.zIndex = 1000;
        } else if (index === currentCardIndex + 1) {
            card.classList.add('next');
            card.style.zIndex = 999;
        } else {
            card.classList.add('hidden');
            card.style.zIndex = 1000 - index; // Keep z-index consistent for hidden cards
        }
    });
}

function loadCards() {
    // Load current card
    if (currentCardIndex < companiesData.length && !loadedCards.has(currentCardIndex)) {
        const cardData = companiesData[currentCardIndex];
        const cardElement = createCardElement(cardData, currentCardIndex);
        cardContainer.appendChild(cardElement);
        loadedCards.set(currentCardIndex, cardElement);
        updateScrollButtonsVisibility(cardElement); // Call for the newly loaded card
    }

    // Load next card
    if (currentCardIndex + 1 < companiesData.length && !loadedCards.has(currentCardIndex + 1)) {
        const cardData = companiesData[currentCardIndex + 1];
        const cardElement = createCardElement(cardData, currentCardIndex + 1);
        cardContainer.appendChild(cardElement);
        loadedCards.set(currentCardIndex + 1, cardElement);
    }

    updateCardVisibility();

    if (currentCardIndex >= companiesData.length) {
        noCardsMessage.classList.remove('hidden'); // Show message if no cards left
    } else {
        noCardsMessage.classList.add('hidden'); // Hide message if cards are present
    }
}

function startDrag(card, clientX, clientY) {
    isDragging = true;
    dragStartX = clientX;
    dragStartY = clientY;
    currentDeltaX = 0; // Reset currentDeltaX at the start of a new drag
    currentDeltaY = 0; // Reset currentDeltaY at the start of a new drag

    card.style.transition = 'none'; // Disable transitions during active drag
    card.style.cursor = 'grabbing';
    card.style.zIndex = 1001; // Bring current card to front during drag
    if (showDebugLines) {
        overlayLineLeft.style.display = 'block'; // Show the overlay line
        overlayLineRight.style.display = 'block'; // Show the overlay line
    }
}

function performDrag(clientX, clientY) {
    if (!isDragging) return;

    let activeCard = loadedCards.get(currentCardIndex);

    if (!activeCard) return;

    currentDeltaX = clientX - dragStartX;
    currentDeltaY = clientY - dragStartY;

    // Apply translation directly
    activeCard.style.transform = `translate(calc(-50% + ${currentDeltaX}px), calc(-50% + ${currentDeltaY}px))`;
}

function endDrag() {
    if (!isDragging) return;
    isDragging = false;

    let card = loadedCards.get(currentCardIndex);

    if (!card) return;

    card.style.transition = `transform ${animationDuration} ease-out`; // Transition for transform
    card.style.cursor = 'grab';
    card.style.zIndex = 1000; // Reset z-index after drag
    if (showDebugLines) {
        overlayLineLeft.style.display = 'none'; // Hide the overlay line
        overlayLineRight.style.display = 'none'; // Hide the overlay line
    }

    if (currentDeltaX >= swipeThreshold) { // Swiped Right
        const companyName = companiesData[currentCardIndex].company_name;
        saveSwipeData(companyName, true);
        if (auth.currentUser) {
            viewedCompanies.add(companyName);
        }
        card.style.transform = `translate(calc(-50% + ${window.innerWidth}px), -50%)`; // Animate off-screen to the right
        showSwipeIcon(greenTick, 2000);
        card.addEventListener('transitionend', () => {
            card.remove();
            loadedCards.delete(currentCardIndex);
            currentCardIndex++;
            loadCards(); // Load next set of cards
            if (auth.currentUser) {
                updateProgressWithCurrentFilters();
            } else {
                updateProgressDisplay(currentCardIndex, companiesData.length, false);
            }
        }, { once: true });
    } else if (currentDeltaX <= -swipeThreshold) { // Swiped Left
        const companyName = companiesData[currentCardIndex].company_name;
        saveSwipeData(companyName, false);
        if (auth.currentUser) {
            viewedCompanies.add(companyName);
        }
        card.style.transform = `translate(calc(-50% - ${window.innerWidth}px), -50%)`; // Animate off-screen to the left
        showSwipeIcon(redCross, 2000);
        card.addEventListener('transitionend', () => {
            card.remove();
            loadedCards.delete(currentCardIndex);
            currentCardIndex++;
            loadCards(); // Load next set of cards
            if (auth.currentUser) {
                updateProgressWithCurrentFilters();
            } else {
                updateProgressDisplay(currentCardIndex, companiesData.length, false);
            }
        }, { once: true });
    } else { // Not a complete swipe, spring back
        card.style.transform = 'translate(-50%, -50%)'; // Center the card
        updateCardVisibility(); // Ensure correct classes are applied
    }
}

// Global Mouse Events
document.addEventListener('mousemove', (e) => {
if (isDragging) {
    performDrag(e.clientX, e.clientY);
}
});

document.addEventListener('mouseup', () => {
if (isDragging) {
    endDrag();
}
});

// Global Touch Events
document.addEventListener('touchmove', (e) => {
if (isDragging && e.touches.length === 1) {
    e.preventDefault(); // Prevent page scrolling
    performDrag(e.touches[0].clientX, e.touches[0].clientY);
}
}, { passive: false });

document.addEventListener('touchend', () => {
if (isDragging) {
    endDrag();
}
});

const getCompaniesBaseUrl = 'https://get-companies-xwexenag7a-uc.a.run.app';
const getViewedCompaniesBaseUrl = 'https://get-viewed-companies-xwexenag7a-uc.a.run.app'; // New endpoint for viewed companies

let allCompanies = []; // Store all companies fetched from the backend
let viewedCompanies = new Set(); // Store company names viewed by the user

const getCompanyDetailsBaseUrl = 'https://get-company-details-xwexenag7a-uc.a.run.app'; // New endpoint for single company details

async function fetchAllCompanies() {
    try {
        const response = await fetch(getCompaniesBaseUrl);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        allCompanies = await response.json();
        console.log('Fetched all companies data:', allCompanies);
    } catch (error) {
        console.error('Error fetching all companies data:', error);
        noCardsMessage.textContent = 'Failed to fetch cards. Please try again later.'; // Error message
        noCardsMessage.classList.remove('hidden');
    }
}

async function fetchCompanyDetails(companyName) {
    try {
        const response = await fetch(`${getCompanyDetailsBaseUrl}?companyName=${encodeURIComponent(companyName)}`);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const company = await response.json();
        console.log('Fetched single company data:', company);
        return company;
    } catch (error) {
        console.error('Error fetching company details:', error);
        return null;
    }
}

async function fetchViewedCompanies() {
    const user = auth.currentUser;
    if (!user) {
        viewedCompanies.clear(); // Clear viewed companies if user logs out
        return;
    }

    try {
        const idToken = await user.getIdToken();
        const response = await fetch(getViewedCompaniesBaseUrl, {
            headers: {
                'Authorization': `Bearer ${idToken}`
            }
        });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        viewedCompanies = new Set(data.map(company => company.companyName));
        console.log('Fetched viewed companies:', viewedCompanies);
    } catch (error) {
        console.error('Error fetching viewed companies:', error);
        viewedCompanies.clear(); // Clear on error to avoid stale data
        updateProgressDisplay(0, 0, false); // Reset progress on error
    }
}

async function updateProgressWithCurrentFilters() {
    // Denominator is the total number of companies matching the filters, ignoring the "not seen before" toggle.
    const filtersForDenominator = { ...currentFilters };
    delete filtersForDenominator.notSeenBefore;

    const companiesMatchingFilters = filterCompanies(allCompanies, filtersForDenominator);
    const denominator = companiesMatchingFilters.length;

    // Numerator is the number of seen companies that are within the filtered set.
    const companyNamesMatchingFilters = new Set(companiesMatchingFilters.map(c => c.company_name));
    let numerator = 0;
    for (const seenCompany of viewedCompanies) {
        if (companyNamesMatchingFilters.has(seenCompany)) {
            numerator++;
        }
    }
    
    updateProgressDisplay(numerator, denominator, false);
}

function updateProgressDisplay(seenCount, totalCount, isLoading) {
    if (progressLoading) {
        if (isLoading) {
            progressLoading.classList.add('hidden');
            progressDisplay.classList.remove('hidden');
            if (seenCardsCount) seenCardsCount.textContent = '-';
            if (totalCardsCount) totalCardsCount.textContent = '-';
            if (progressBar) progressBar.style.width = '0%';
        } else {
            progressLoading.classList.add('hidden');
            progressDisplay.classList.remove('hidden');
            if (seenCardsCount) seenCardsCount.textContent = seenCount;
            if (totalCardsCount) totalCardsCount.textContent = totalCount;

            // Update progress bar
            if (progressBar && totalCount > 0) {
                const progressPercentage = (seenCount / totalCount) * 100;
                progressBar.style.width = `${progressPercentage}%`;
            } else if (progressBar) {
                progressBar.style.width = '0%';
            }
        }
    }
}

function filterCompanies(companies, filters) {
    let filtered = companies;

    // Apply "not seen before" filter first if enabled and user is logged in
    if (filters.notSeenBefore && auth.currentUser) {
        filtered = filtered.filter(company => !viewedCompanies.has(company.company_name));
    }

    for (const key in filters) {
        if (key === 'notSeenBefore') {
            continue; // Already handled
        }

        const filterValues = filters[key].map(v => v.toLowerCase());

        filtered = filtered.filter(company => {
            if (key === 'location') {
                const companyFullLocation = company.location || '';
                const companyLocationParts = companyFullLocation.split(',').map(p => p.trim().toLowerCase()).filter(p => p);
                const companyCountry = companyLocationParts.length > 0 ? companyLocationParts[companyLocationParts.length - 1] : '';
                return filterValues.some(fv => fv === companyCountry);
            } else if (key === 'industries') {
                const companyIndustries = (company.industries || []).map(ind => ind.toLowerCase());
                return filterValues.some(fv => companyIndustries.includes(fv));
            } else if (key === 'tags') {
                const companyTags = (company.tags || []).map(tag => tag.toLowerCase());
                const normalizedFilterValues = filterValues.map(fv => normalizeTagForFiltering(fv));
                return normalizedFilterValues.some(nfv => companyTags.includes(nfv));
            } else if (key === 'batch') {
                const companyBatch = (company.batch || '').toLowerCase();
                return filterValues.some(fv => companyBatch.includes(fv));
            } else if (key === 'status') {
                const companyStatus = (company.status || '').toLowerCase();
                return filterValues.some(fv => companyStatus.includes(fv));
            }
            return true; // If filter key is not recognized, don't filter
        });
    }
    return filtered;
}

async function applyFiltersAndLoadCards(filters = {}) {
    updateProgressDisplay(0, 0, true); // Show loading indicator
    noCardsMessage.innerHTML = 'Please wait, fetching details...<br>Swipe left and right to record your interest.'; // Set loading message
    noCardsMessage.classList.remove('hidden'); // Show loading message
    loadedCards.clear(); // Clear loaded cards
    cardContainer.innerHTML = ''; // Clear existing cards from display

    const selectedCompanyFromHistory = localStorage.getItem('selectedCompany');
    if (selectedCompanyFromHistory) {
        const companyDetails = await fetchCompanyDetails(selectedCompanyFromHistory);
        if (companyDetails) {
            companiesData = [companyDetails]; // Load only the selected company
            currentCardIndex = 0; // Start with the selected company
            localStorage.removeItem('selectedCompany'); // Clear the stored company
        } else {
            companiesData = []; // No company found, show no cards message
            currentCardIndex = 0;
        }
    } else {
        // Ensure all companies are fetched
        if (allCompanies.length === 0) {
            await fetchAllCompanies();
        }
        // Ensure viewed companies are fetched if user is logged in
        if (auth.currentUser) {
            await fetchViewedCompanies();
        }
        companiesData = filterCompanies(allCompanies, filters);
        noCardsMessage.innerHTML = 'No cards left!';
        currentCardIndex = 0;
    }

    if (companiesData.length === 0) {
        noCardsMessage.innerHTML = 'No cards left!'; // Set message if no companies are fetched
        noCardsMessage.classList.remove('hidden');
    } else {
        noCardsMessage.classList.add('hidden');
    }
    console.log('Filtered companies data:', companiesData);
    loadCards(); // Load cards with the filtered data

    // Update progress display based on sign-in status
    if (auth.currentUser) {
        updateProgressWithCurrentFilters();
    } else {
        updateProgressDisplay(currentCardIndex, companiesData.length, false);
    }
}


function updateScrollButtonsVisibility(cardDiv) {
const scrollContainer = cardDiv.querySelector('#longDescriptionScrollContainer');
const scrollUpButton = cardDiv.querySelector('.scroll-up-button');
const scrollDownButton = cardDiv.querySelector('.scroll-down-button');

if (scrollContainer && scrollUpButton && scrollDownButton) {
    if (scrollContainer.scrollHeight > scrollContainer.clientHeight) {
    scrollUpButton.classList.remove('hidden');
    scrollDownButton.classList.remove('hidden');
    } else {
    scrollUpButton.classList.add('hidden');
    scrollDownButton.classList.add('hidden');
    }
}
}

// Call updateScrollButtonsVisibility on window resize for all loaded cards
window.addEventListener('resize', () => {
loadedCards.forEach(cardDiv => updateScrollButtonsVisibility(cardDiv));
});

window.onload = function () {
    currentCardIndex = 0; // Start with the first company card
    applyFiltersAndLoadCards(currentFilters); // Load cards based on initial state

    google.accounts.id.initialize({
        client_id: "24655848319-me0urcvhsslvkh7l885ii64udlo3idvu.apps.googleusercontent.com", // Use your actual client ID here
        callback: handleCredentialResponse
    });
    google.accounts.id.prompt(); // Display the One Tap prompt
};

// Theme switcher logic
const themeToggle = document.querySelector('.ui-switch input[type="checkbox"]');

function setTheme(isDark) {
    if (isDark) {
        document.body.classList.add('dark');
        mainContainer.classList.add('dark');
        localStorage.setItem('theme', 'dark');
        themeToggle.checked = true;
    } else {
        document.body.classList.remove('dark');
        mainContainer.classList.remove('dark');
        localStorage.setItem('theme', 'light');
        themeToggle.checked = false;
    }
}

// Check for saved theme preference on page load
const savedTheme = localStorage.getItem('theme');
setTheme(savedTheme === 'dark');


themeToggle.addEventListener('change', (e) => {
    setTheme(e.target.checked);
});


async function saveSwipeData(companyName, isSwipedRight) {
const user = auth.currentUser;
if (!user) {
    console.warn("User not authenticated. Swipe data will not be saved.");
    return;
}

try {
    const idToken = await user.getIdToken();
    const response = await fetch('https://save-swipe-xwexenag7a-uc.a.run.app', { // Replace with your Cloud Function URL
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`
    },
    body: JSON.stringify({
        companyName: companyName,
        isSwipedRight: isSwipedRight
    })
    });

    if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
    }

    // Add the company to the local viewedCompanies set immediately after a successful swipe
    viewedCompanies.add(companyName);
    console.log("Swipe data sent to Cloud Function successfully! Company added to local viewed list.");
} catch (error) {
    console.error("Error sending swipe data to Cloud Function:", error);
}
}

// Google One Tap Sign-in
function handleCredentialResponse(response) {
const idToken = response.credential;
const credential = firebase.auth.GoogleAuthProvider.credential(idToken);

auth.signInWithCredential(credential)
    .then((result) => {
    console.log("User signed in with Google One Tap:", result.user);
    // User is signed in, you can now proceed with your application logic
    })
    .catch((error) => {
    console.error("Firebase authentication with Google One Tap failed:", error);
    });
}

const signInBanner = document.getElementById('signInBanner');
const googleSignInOutButton = document.getElementById('googleSignInOutButton');
const profilePic = document.getElementById('profilePic'); // Get the profile picture element

// Combined authentication state change listener
auth.onAuthStateChanged((user) => {
    const notSeenBeforeFilterContainer = document.getElementById('notSeenBeforeFilterContainer');
    const signInMessageContainer = document.getElementById('signInMessageContainer');
    const notSeenBeforeToggle = document.getElementById('notSeenBeforeToggle'); // Get the toggle itself

    if (user) {
        // User is signed in
        signInBanner.classList.add('hidden');
        googleSignInOutButton.textContent = 'Sign out';
        googleSignInOutButton.onclick = () => auth.signOut();

        // Display profile picture
        if (user.photoURL) {
            profilePic.src = user.photoURL;
            profilePic.classList.remove('hidden');
        } else {
            profilePic.classList.add('hidden');
            profilePic.src = '';
        }

        // Show "Not seen before" toggle, hide "Sign in" message
        if (notSeenBeforeFilterContainer) notSeenBeforeFilterContainer.classList.remove('hidden');
        if (signInMessageContainer) signInMessageContainer.classList.add('hidden');
        applyFiltersAndLoadCards(currentFilters); // Re-apply filters when user signs in
        // Corrected: Calculate seenCount based on current filtered companies and viewedCompanies
        updateProgressWithCurrentFilters();
    } else {
        // User is signed out
        signInBanner.classList.remove('hidden');
        googleSignInOutButton.textContent = 'Sign in with Google';
        googleSignInOutButton.onclick = () => {
            const provider = new firebase.auth.GoogleAuthProvider();
            auth.signInWithPopup(provider)
                .then((result) => {
                    console.log("User signed in with Google Popup:", result.user);
                })
                .catch((error) => {
                    console.error("Firebase authentication with Google Popup failed:", error);
                });
        };

        // Hide profile picture
        profilePic.classList.add('hidden');
        profilePic.src = '';

        // Hide "Not seen before" toggle, show "Sign in" message
        if (notSeenBeforeFilterContainer) notSeenBeforeFilterContainer.classList.add('hidden');
        if (signInMessageContainer) signInMessageContainer.classList.remove('hidden');
        // Also ensure the toggle is unchecked if the user signs out
        if (notSeenBeforeToggle) notSeenBeforeToggle.checked = false;
        applyFiltersAndLoadCards(currentFilters); // Re-apply filters when user signs out
        updateProgressDisplay(currentCardIndex, companiesData.length, false); // Update progress for signed-out user
    }
});
const menuButton = document.getElementById('menuButton');
const menuPanel = document.getElementById('menuPanel');
const collapseButton = document.getElementById('collapseButton');
let currentFilters = {}; // Define currentFilters globally
const filterSection = document.getElementById('filterSection');

if (menuButton && menuPanel && collapseButton) {
menuButton.addEventListener('click', () => {
    if (auth.currentUser) {
        updateProgressWithCurrentFilters();
    }
    menuPanel.classList.toggle('-translate-x-full');
    // Optional: to ensure it's not -translate-x-full and translate-x-0 at the same time
    if (!menuPanel.classList.contains('-translate-x-full')) {
    menuPanel.classList.add('translate-x-0');
    } else {
    menuPanel.classList.remove('translate-x-0');
    }
});

collapseButton.addEventListener('click', () => {
    menuPanel.classList.add('-translate-x-full');
    menuPanel.classList.remove('translate-x-0');
});

// Close menu when clicking outside
document.addEventListener('click', (event) => {
    const isMenuOpen = !menuPanel.classList.contains('-translate-x-full');
    const isClickInsideMenu = menuPanel.contains(event.target);
    const isClickOnMenuButton = menuButton.contains(event.target);
    const isClickOnThemeToggle = themeToggle.contains(event.target); // Check if click is on theme toggle

    if (isMenuOpen && !isClickInsideMenu && !isClickOnMenuButton && !isClickOnThemeToggle) {
    menuPanel.classList.add('-translate-x-full');
    menuPanel.classList.remove('translate-x-0');
    }
});
}

// Filter Logic
const metadata = {
"location": [ "Algeria", "Argentina", "Australia", "Austria", "Bahrain", "Bangladesh", "Belgium", "Brazil", "Canada", "Chile", "China", "Colombia", "Costa Rica", "Croatia", "Czechia", "Democratic Republic of the Congo", "Denmark", "Ecuador", "Egypt", "Estonia", "Ethiopia", "Finland", "France", "Georgia", "Germany", "Ghana", "Greece", "Hong Kong", "Hungary", "India", "Indonesia", "Iraq", "Ireland", "Israel", "Italy", "Ivory Coast", "Japan", "Kenya", "Latvia", "Lithuania", "Malaysia", "Mexico", "Morocco", "Namibia", "Nepal", "Netherlands", "New Zealand", "Nigeria", "Norway", "Pakistan", "Panama", "Peru", "Philippines", "Poland", "Puerto Rico", "Remote", "Romania", "Russia", "Saudi Arabia", "Senegal", "Seychelles", "Singapore", "Slovenia", "South Africa", "South Korea", "Spain", "Sweden", "Switzerland", "Tanzania", "Turkey", "USA", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "Venezuela", "Vietnam", "Zambia" ],
"industries": [
    "Agriculture", "Analytics", "Apparel and Cosmetics", "Asset Management", "Automotive", "Aviation and Space", "B2B", "Banking and Exchange", "Climate", "Construction", "Consumer", "Consumer Electronics", "Consumer Finance", "Consumer Health and Wellness", "Content", "Credit and Lending", "Diagnostics", "Drones", "Drug Discovery and Delivery", "Education", "Energy", "Engineering, Product and Design", "Finance and Accounting", "Fintech", "Food and Beverage", "Gaming", "Government", "Healthcare", "Healthcare IT", "Healthcare Services", "Home and Personal", "Housing and Real Estate", "Human Resources", "Industrial Bio", "Industrials", "Infrastructure", "Insurance", "Job and Career Services", "Legal", "Manufacturing and Robotics", "Marketing", "Medical Devices", "Office Management", "Operations", "Payments", "Productivity", "Real Estate and Construction", "Recruiting and Talent", "Retail", "Sales", "Security", "Social", "Supply Chain and Logistics", "Therapeutics", "Transportation Services", "Travel, Leisure and Tourism", "Unspecified", "Virtual and Augmented Reality"
],
"tags": [
    "3D-printed-foods", "3D-printing", "advanced-materials", "advertising", "aerospace", "agriculture", "AI", "AI-assistant", "AI-enhanced-learning", "AI-powered-drug-discovery", "AIops", "air-taxis", "airlines", "airplanes", "alternative-battery-tech", "alternative-fuels", "analytics", "anti-aging", "API", "APIs", "apparel", "AR", "architecture", "art-trading-platforms", "artificial-intelligence", "assistive-tech", "augmented-reality", "auto-commerce", "automation", "automotive", "autonomous-delivery", "autonomous-trucking", "b2b", "banking-as-a-service", "batteryless-iot-sensors", "beauty", "big-data", "billing", "biometrics", "bioplastic", "biotech", "biotechnology", "blockchain", "booking", "calendar", "call-center", "cannabis", "carbon-capture-and-removal", "careers", "cashierless-checkout", "cell-therapy", "cellular-agriculture", "chat", "chatbot", "chatbots", "china", "civic-tech", "clean-meat", "climate", "climatetech", "cloud-computing", "cloud-gaming", "cloud-workload-protection", "coding-bootcamps", "collaboration", "commercial-space-launch", "community", "compliance", "computational-storage", "computer-vision", "construction", "consumer", "consumer-finance", "consumer-health-services", "consumer-products", "conversational-ai", "conversational-banking", "covid-19", "creator-economy", "crispr", "crm", "crowdfunding", "crowdsourcing", "crypto-web3", "cryptocurrency", "cryptography", "cultivated-meat", "culture", "cultured-meat", "customer-service", "customer-success", "customer-support", "customization", "cyber-insurance", "cybersecurity", "dao", "data-engineering", "data-labeling", "data-science", "data-visualization", "database-sharding", "databases", "dating", "deep-learning", "deepfake-detection", "defi", "delivery", "dental", "design", "design-tools", "developer-tools", "devops", "devsecops", "diagnostics", "digital-freight-brokerage", "digital-health", "diversity-&-inclusion", "documents", "drones", "drug-delivery", "drug-discovery", "e-commerce", "edge-computing-semiconductors", "edtech", "education", "elearning", "election-tech", "electric-vehicles", "electronics", "email", "emerging-markets", "energy", "energy-storage", "enterprise", "enterprise-software", "entertainment", "esports", "fashion", "feedback", "femtech", "fertility-tech", "finance", "finops", "fintech", "fitness", "food", "food-&-beverage", "food-service-robots-&-machines", "food-tech", "fraud-detection", "fraud-prevention", "fundraising", "furniture", "fusion-energy", "gaming", "gardening", "gene-therapy", "generative-ai", "genetic-engineering", "genomics", "geographic-information-system", "ghost-kitchens", "govtech", "graphql", "grocery", "hard-tech", "hardware", "health-&-wellness", "health-insurance", "health-tech", "healthcare", "healthcare-it", "home-automation", "home-services", "housing", "hr-tech", "human-resources", "hydrogen-energy", "identity", "immigration", "income-share-agreements", "india", "indoor-mapping", "industrial", "industrial-workplace-safety", "infrastructure", "insurance", "international", "investing", "investments", "iot", "iot-security", "kids", "kubernetes", "lab-on-a-chip", "latin-america", "legal", "legaltech", "lending", "lidar", "live", "location-based", "logistics", "machine-learning", "manufacturing", "maritime", "market-research", "marketing", "marketplace", "media", "medical-devices", "medical-robotics", "mental-health", "mental-health-tech", "messaging", "metaverse", "microfluidics", "microinsurance", "mining", "ml", "mobility", "monitoring", "music", "nanomedicine", "nanosensors", "nanotechnology", "navigation", "neobank", "networks", "neurotechnology", "next-gen-network-security", "nft", "nlp", "no-code", "nonprofit", "note-taking", "notifications", "oncology", "open-source", "operations", "payments", "payroll", "pediatrics", "personalization", "plant-based-meat", "podcasts", "primary-care", "privacy", "procurement", "productivity", "proptech", "psychedelics", "quantum-computing", "radar", "real-estate", "recommendation-system", "recruiting", "referrals", "regtech", "reinforcement-learning", "remittances", "remote", "remote-work", "renewable-energy", "restaurant-tech", "retail", "retail-tech", "reviews", "ridesharing", "robotic-process-automation", "robotic-surgery", "robotics", "rocketry", "saas", "sales", "sales-enablement", "satellites", "scheduling", "search", "security", "security-orchestration-automation-and-response-(soar)", "self-driving-vehicles", "semiconductors", "seo", "skincare", "sleep-tech", "small-modular-reactors", "smart-clothing", "smart-home-assistants", "smart-locks", "smb", "sms", "social", "social-media", "social-network", "solar-power", "space-exploration", "speech-recognition", "sports-tech", "stocks", "subscriptions", "supply-chain", "sustainability", "sustainable-agriculture", "sustainable-fashion", "sustainable-tourism", "swarm-robotics", "synthetic-biology", "talent-acquisition", "team-collaboration", "telecommunications", "telehealth", "telemedicine", "therapeutics", "ticketing", "time-series", "trading", "transportation", "travel", "trust-&-safety", "unmanned-vehicle", "vertical-farming", "video", "virtual-reality", "vr-health", "warehouse-management-tech", "weather", "web-development", "women's-health", "workflow-automation"
],
"batch": [
    "Fall 2024", "Spring 2025", "Summer 2006", "Summer 2007", "Summer 2008", "Summer 2009", "Summer 2010", "Summer 2011", "Summer 2012", "Summer 2013", "Summer 2014", "Summer 2015", "Summer 2016", "Summer 2017", "Summer 2018", "Summer 2019", "Summer 2020", "Summer 2021", "Summer 2022", "Summer 2023", "Summer 2024", "Summer 2025", "Winter 2006", "Winter 2007", "Winter 2008", "Winter 2009", "Winter 2010", "Winter 2011", "Winter 2012", "Winter 2013", "Winter 2014", "Winter 2015", "Winter 2016", "Winter 2017", "Winter 2018", "Winter 2019", "Winter 2020", "Winter 2021", "Winter 2022", "Winter 2023", "Winter 2024", "Winter 2025"
],
"status": [
    "Acquired", "Active", "Inactive", "Public"
]
};

// Extract unique country names from the location metadata
// The metadata.location now contains full location strings, not just countries.
// We will use these full strings for filtering.
// No change needed for metadata.location itself, as it's already populated correctly.

function createCollapsibleFilter(title, contentHtml, isMainFilter = false) {
const filterDiv = document.createElement('div');
filterDiv.classList.add('collapsible-item', 'bg-white', 'rounded-lg', 'shadow-sm', 'mb-2');

const header = document.createElement('div');
header.classList.add('collapsible-header');
header.innerHTML = `
    <span>${title}</span>
    <span class="toggle-icon">+</span>
`;
filterDiv.appendChild(header);

const content = document.createElement('div');
content.classList.add('collapsible-content');
content.innerHTML = contentHtml;
filterDiv.appendChild(content);

header.addEventListener('click', (event) => {
    // Only toggle if the click is not on a checkbox or its associated label
    const isCheckboxOrLabel = event.target.matches('input[type="checkbox"]') || event.target.closest('label')?.querySelector('input[type="checkbox"]');
    if (!isCheckboxOrLabel) {
    content.classList.toggle('active');
    const icon = header.querySelector('.toggle-icon');
    if (content.classList.contains('active')) {
        icon.textContent = '-';
    } else {
        icon.textContent = '+';
    }
    }
});

return filterDiv;
}

// Modified function to generate location filters (using full location strings)
function generateLocationFilters(locations) {
    // Sort locations alphabetically for consistent display
    const sortedLocations = [...locations].sort();
    const listItems = sortedLocations.map(location => `<li class="py-1"><label class="flex items-center gap-2 cursor-pointer hover:bg-gray-50 px-2 rounded-md"><input type="checkbox" class="filter-checkbox form-checkbox h-4 w-4 text-blue-600 rounded" data-id="Location-${location.replace(/\s/g, '-')}" /> ${location}</label></li>`).join('');
    return `<ul class="space-y-1"><li><label class="flex items-center gap-2 cursor-pointer hover:bg-gray-50 px-2 rounded-md"><input type="checkbox" class="filter-checkbox all-checkbox form-checkbox h-4 w-4 text-blue-600 rounded" data-filter-group="Location" checked /> All</label></li>${listItems}</ul>`;
}

function generateSimpleFilter(title, items) {
let sortedItems = [...items];
if (title === 'Batch') {
    // Custom sort for batch: extract year and sort numerically, then by season
    sortedItems.sort((a, b) => {
    const yearA = parseInt(a.match(/\d{4}/)[0]);
    const yearB = parseInt(b.match(/\d{4}/)[0]);
    if (yearA !== yearB) {
        return yearA - yearB;
    }
    // If years are the same, sort by season (e.g., Fall, Spring, Summer, Winter)
    const seasonOrder = { "Fall": 0, "Spring": 1, "Summer": 2, "Winter": 3 };
    const seasonA = a.split(' ')[0];
    const seasonB = b.split(' ')[0];
    return seasonOrder[seasonA] - seasonOrder[seasonB];
    });
} else {
    sortedItems.sort(); // Default alphabetical sort for other filters
}
const listItems = sortedItems.map(item => `<li class="py-1"><label class="flex items-center gap-2 cursor-pointer hover:bg-gray-50 px-2 rounded-md"><input type="checkbox" class="filter-checkbox form-checkbox h-4 w-4 text-blue-600 rounded" data-id="${title}-${item.replace(/\s/g, '-')}" /> ${title === 'Tags' ? formatTag(item) : item}</label></li>`).join('');
return `<ul class="space-y-1"><li><label class="flex items-center gap-2 cursor-pointer hover:bg-gray-50 px-2 rounded-md"><input type="checkbox" class="filter-checkbox all-checkbox form-checkbox h-4 w-4 text-blue-600 rounded" data-filter-group="${title}" checked /> All</label></li>${listItems}</ul>`;
}

// Populate filters
if (filterSection) {
// Main "Filter" collapsible menu
const mainFilterContent = document.createElement('div');
mainFilterContent.classList.add('main-filter-card'); /* Apply new class */

// Location Filter (now using generateLocationFilters)
const locationHtml = generateLocationFilters(metadata.location);
mainFilterContent.appendChild(createCollapsibleFilter('Location', locationHtml));

// Industries Filter
const industriesHtml = generateSimpleFilter('Industries', metadata.industries);
mainFilterContent.appendChild(createCollapsibleFilter('Industries', industriesHtml));

// Tags Filter
const tagsHtml = generateSimpleFilter('Tags', metadata.tags);
mainFilterContent.appendChild(createCollapsibleFilter('Tags', tagsHtml));

// Batch Filter
const batchHtml = generateSimpleFilter('Batch', metadata.batch);
mainFilterContent.appendChild(createCollapsibleFilter('Batch', batchHtml));

// Status Filter
const statusHtml = generateSimpleFilter('Status', metadata.status);
mainFilterContent.appendChild(createCollapsibleFilter('Status', statusHtml));

// Not Seen Before Toggle
const notSeenBeforeToggleHtml = `
    <div id="notSeenBeforeFilterContainer" class="collapsible-header">
        <span>Not seen before</span>
        <label class="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" value="" class="sr-only peer" id="notSeenBeforeToggle">
            <div class="w-9 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 dark:peer-focus:ring-blue-800 rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-gray-600 peer-checked:bg-blue-600"></div>
        </label>
    </div>
    <div id="signInMessageContainer" class="collapsible-header hidden">
        <span>Sign in to use "Not seen before" filter</span>
    </div>
`;
mainFilterContent.insertAdjacentHTML('beforeend', notSeenBeforeToggleHtml);

// Add Apply Filters button inside mainFilterContent
const applyFiltersButtonHtml = `
    <div class="mt-4 flex justify-center gap-2">
    <button id="applyFiltersButton" class="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded w-full">
        Apply Filters
    </button>
    <button id="resetFiltersButton" class="bg-gray-300 hover:bg-gray-400 text-gray-800 font-bold py-2 px-4 rounded">
        <svg class="w-6 h-6" fill="currentColor" viewBox="0 0 1920 1920" xmlns="http://www.w3.org/2000/svg" transform="matrix(-1, 0, 0, 1, 0, 0)rotate(180)"><g id="SVGRepo_bgCarrier" stroke-width="0"></g><g id="SVGRepo_tracerCarrier" stroke-linecap="round" stroke-linejoin="round"></g><g id="SVGRepo_iconCarrier"> <path d="M960 0v213.333c411.627 0 746.667 334.934 746.667 746.667S1371.627 1706.667 960 1706.667 213.333 1371.733 213.333 960c0-197.013 78.4-382.507 213.334-520.747v254.08H640V106.667H53.333V320h191.04C88.64 494.08 0 720.96 0 960c0 529.28 430.613 960 960 960s960-430.72 960-960S1489.387 0 960 0" fill-rule="evenodd"></path> </g></svg>
    </button>
    </div>
`;
mainFilterContent.insertAdjacentHTML('beforeend', applyFiltersButtonHtml);

const mainFilterCollapsible = createCollapsibleFilter('Filter', mainFilterContent.innerHTML, true);
filterSection.appendChild(mainFilterCollapsible);

// Re-attach event listener for applyFiltersButton after it's rendered
const applyFiltersButton = mainFilterCollapsible.querySelector('#applyFiltersButton');
if (applyFiltersButton) {
    applyFiltersButton.addEventListener('click', () => {
    const activeFilters = {};
    filterSection.querySelectorAll('.filter-checkbox:checked:not(.all-checkbox)').forEach(checkbox => {
        const dataId = checkbox.dataset.id;
        let group, value;

        if (dataId.startsWith('Location-')) {
            group = 'Location';
            value = dataId.substring('Location-'.length).replace(/-/g, ' '); // Get the full location string
        } else {
            group = dataId.split('-')[0];
            value = dataId.substring(group.length + 1).replace(/-/g, ' '); // Get the rest of the string and convert hyphens back to spaces
        }

        if (!activeFilters[group.toLowerCase()]) {
            activeFilters[group.toLowerCase()] = [];
        }
        activeFilters[group.toLowerCase()].push(value);
    });

    // Add notSeenBeforeToggle filter
    const notSeenBeforeToggle = document.getElementById('notSeenBeforeToggle');
    if (notSeenBeforeToggle && notSeenBeforeToggle.checked) {
        activeFilters.notSeenBefore = true;
    }

    console.log('Applying filters:', activeFilters);
    currentFilters = activeFilters; // Update currentFilters
    applyFiltersAndLoadCards(currentFilters);
    menuPanel.classList.add('-translate-x-full'); // Collapse menu after applying filters
    menuPanel.classList.remove('translate-x-0');
    });
}

// Add event listener for resetFiltersButton
const resetFiltersButton = mainFilterCollapsible.querySelector('#resetFiltersButton');
if (resetFiltersButton) {
    resetFiltersButton.addEventListener('click', () => {
    filterSection.querySelectorAll('.filter-checkbox').forEach(checkbox => {
        checkbox.checked = false;
        checkbox.indeterminate = false;
    });
    // Reset notSeenBeforeToggle
    const notSeenBeforeToggle = document.getElementById('notSeenBeforeToggle');
    if (notSeenBeforeToggle) {
        notSeenBeforeToggle.checked = false;
    }

    console.log('Resetting filters');
    currentFilters = {}; // Reset currentFilters
    applyFiltersAndLoadCards(currentFilters); // Fetch all data without filters
    menuPanel.classList.add('-translate-x-full'); // Collapse menu after resetting filters
    menuPanel.classList.remove('translate-x-0');
    });
}

// Add event listeners for nested collapsibles
mainFilterCollapsible.querySelectorAll('.collapsible-content .collapsible-header').forEach(header => {
    header.addEventListener('click', (event) => {
    event.stopPropagation(); // Prevent parent collapsible from toggling
    // Only toggle if the click is not on a checkbox or its associated label
    const isCheckboxOrLabel = event.target.matches('input[type="checkbox"]') || event.target.closest('label')?.querySelector('input[type="checkbox"]');
    if (!isCheckboxOrLabel) {
        const content = header.nextElementSibling;
        if (content && content.classList.contains('collapsible-content')) {
        content.classList.toggle('active');
        const icon = header.querySelector('.toggle-icon');
        if (content.classList.contains('active')) {
            icon.textContent = '-';
        } else {
            icon.textContent = '+';
        }
        }
    }
    });
});

// Checkbox logic
filterSection.addEventListener('change', (event) => {
    if (event.target.matches('.filter-checkbox')) {
    const changedCheckbox = event.target;
    const isChecked = changedCheckbox.checked;
    const listItem = changedCheckbox.closest('li');
    const filterGroup = changedCheckbox.dataset.filterGroup;

    // Handle "All" checkbox change
    if (changedCheckbox.classList.contains('all-checkbox')) {
        const groupContainer = changedCheckbox.closest('.collapsible-content');
        const checkboxesInGroup = groupContainer.querySelectorAll('.filter-checkbox:not(.all-checkbox)');
        checkboxesInGroup.forEach(cb => {
        cb.checked = isChecked;
        cb.indeterminate = false; // Clear indeterminate state for individual checkboxes
        });
    } else {
        // Handle individual checkbox change
        // For country filters, there are no nested parents, so this block can be simplified
        // Update "All" checkbox state for the current filter group
        const groupContainer = changedCheckbox.closest('.collapsible-content');
        const allCheckbox = groupContainer.querySelector('.all-checkbox');
        if (allCheckbox) {
        const checkboxesInGroup = groupContainer.querySelectorAll('.filter-checkbox:not(.all-checkbox)');
        const allChecked = Array.from(checkboxesInGroup).every(cb => cb.checked);
        const anyChecked = Array.from(checkboxesInGroup).some(cb => cb.checked);

        if (allChecked) {
            allCheckbox.checked = true;
            allCheckbox.indeterminate = false;
        } else if (anyChecked) {
            allCheckbox.checked = false;
            allCheckbox.indeterminate = true;
        } else {
            allCheckbox.checked = false;
            allCheckbox.indeterminate = false;
        }
        }
    }
    }
});

// Apply Filters Button Logic
// The event listener is now attached directly after the mainFilterCollapsible is appended.
// This block is no longer needed.
}
