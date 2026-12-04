// Track currently selected element
let currentSelectedElement = null;
let cardVisible = false;

// Helper function to log in development
function debugLog(message) {
  if (true) { // Set to true during development
    console.log(`42 Profile Extension: ${message}`);
  }
}

// Discord UI junk glued onto profile names (labels + values)
const DISCORD_UI_NOISE = [
  /Add Note \(only visible to you\)/gi,
  /Server Tag\s*:?\s*\S*/gi,
  /Pronouns\s*:?\s*[^\n]*/gi,
  /Account Age/gi,
  /HypeSquad( Balance)?/gi,
  /Member Since/gi,
  /Display Name/gi,
  /Username/gi,
  /Custom Status/gi,
  /Add Friend/gi,
  /Send Message/gi,
  /Remove Friend/gi,
  /View Full Profile/gi,
  /Server Profile/gi,
  /Copy User(name| ID)/gi,
  /\bMute\b/gi,
  /\bBlock\b/gi,
  /\bReport\b/gi,
  /\bMessage\b/gi,
];

function cleanDiscordName(raw) {
  let name = (raw || '').replace(/\u00a0/g, ' ');

  // Split camelCase / PascalCase glued UI: se7tlilServer → se7tlil Server
  name = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  // Split digit→letter glue sometimes: m411kPronouns already handled above

  for (const pattern of DISCORD_UI_NOISE) {
    name = name.replace(pattern, ' ');
  }

  return name.replace(/\s+/g, ' ').trim();
}

function isValid42Login(value) {
  return (
    typeof value === 'string' &&
    value.length >= 3 &&
    value.length <= 20 &&
    /^[a-z][a-z0-9_-]*$/.test(value)
  );
}

// 42 nicknames look like "Name [login]". Case-sensitive on purpose, so server
// tags such as [DBZ] are not mistaken for a login.
function findBracketLogin(text) {
  const match = (text || '').match(/\[\s*([a-z][a-z0-9_-]{2,19})\s*\]/);
  return match ? match[1] : null;
}

// Parse Discord username to extract 42 login
function extract42Login(discordName) {
  debugLog(`Parsing name: ${discordName}`);
  const cleaned = cleanDiscordName(discordName);
  debugLog(`Cleaned name: ${cleaned}`);

  // Prefer [login] style nicknames used at 42
  const bracketMatches = cleaned.match(/\[(.*?)\]/g);
  if (bracketMatches && bracketMatches.length > 0) {
    const bracketContents = bracketMatches.map((match) =>
      match.substring(1, match.length - 1).trim().toLowerCase()
    );
    debugLog(`Found bracket contents: ${bracketContents.join(', ')}`);

    const lowercaseNames = bracketContents.filter(isValid42Login);
    if (lowercaseNames.length > 0) {
      debugLog(`Found valid login in brackets: ${lowercaseNames[0]}`);
      return lowercaseNames[0];
    }
  }

  // Whole cleaned string is a login
  const whole = cleaned.toLowerCase();
  if (isValid42Login(whole)) {
    debugLog(`Using whole name as login: ${whole}`);
    return whole;
  }

  // Prefer the first token (Discord puts the display name first)
  const words = cleaned
    .split(/[\s|/·•,:]+/)
    .map((w) => w.replace(/^\[|\]$/g, '').toLowerCase())
    .filter(Boolean);

  if (words.length > 0 && isValid42Login(words[0])) {
    debugLog(`Using first token as login: ${words[0]}`);
    return words[0];
  }

  for (const word of words) {
    if (isValid42Login(word)) {
      debugLog(`Found valid login in words: ${word}`);
      return word;
    }
  }

  // Last resort: leading login glued to leftover text (se7tlilXXXX)
  const leading = cleaned.toLowerCase().match(/^([a-z][a-z0-9_-]{2,19})/);
  if (leading && isValid42Login(leading[1])) {
    debugLog(`Using leading login match: ${leading[1]}`);
    return leading[1];
  }

  debugLog(`No valid 42 login found in Discord name: ${discordName}`);
  return null;
}

// Prefer specific username selectors; avoid ultra-broad "[class*=name]"
const DISCORD_USERNAME_SELECTORS = [
  '[class*="username"]',
  '[class*="nickname"]',
  '[class*="mention"]',
  'h1[data-text-variant*="heading"]',
  'h2[data-text-variant*="heading"]',
  'span[data-text-variant*="heading"]',
  '[class*="userTag"]',
  '[class*="displayName"]',
];

// Discord profile card / user popout selectors (hash suffixes change often)
const DISCORD_PROFILE_CARD_SELECTORS = [
  '[class*="userPopout"]',
  '[class*="user-profile"]',
  '[class*="userProfile"]',
  '[class*="profilePanel"]',
  '[class*="outer_"][class*="theme"]',
  '[role="dialog"][class*="focusLock"]',
  '[aria-label*="User Profile"]',
  '[aria-label*="Profile"]',
];

// Automatically process username when Discord profile card appears
const profileCardObserver = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    // Check for added nodes (Discord profile card appearing)
    if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
      // Check added nodes for profile cards
      for (const node of mutation.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          // Try all our selectors to find Discord profile cards
          let profileCard = null;
          for (const selector of DISCORD_PROFILE_CARD_SELECTORS) {
            if (node.matches && node.matches(selector)) {
              profileCard = node;
              break;
            } else if (node.querySelector) {
              const foundCard = node.querySelector(selector);
              if (foundCard) {
                profileCard = foundCard;
                break;
              }
            }
          }

          if (profileCard) {
            debugLog('Discord profile card detected via observer!');
            
            // Prefer short, specific name nodes — Discord nests tags/pronouns under username wrappers
            let usernameElement = null;
            const nameCandidates = [];
            for (const selector of DISCORD_USERNAME_SELECTORS) {
              profileCard.querySelectorAll(selector).forEach((el) => {
                const text = (el.textContent || '').trim();
                if (!text || text.length > 80) return;
                nameCandidates.push({ el, text, len: text.length });
              });
            }
            // Also try headings
            profileCard.querySelectorAll('h1, h2, h3').forEach((el) => {
              const text = (el.textContent || '').trim();
              if (!text || text.length > 80) return;
              nameCandidates.push({ el, text, len: text.length });
            });

            nameCandidates.sort((a, b) => a.len - b.len);
            if (nameCandidates.length > 0) {
              usernameElement = nameCandidates[0].el;
              debugLog(
                `Found username element (shortest): ${nameCandidates[0].text}`
              );
            }

            // Build candidate text from username element + whole card (fallback)
            const candidates = [];
            if (usernameElement) {
              candidates.push(usernameElement.textContent.trim());
            }
            // Headings inside the popout are usually the display name
            profileCard.querySelectorAll('h1, h2, h3, [class*="nickname"], [class*="username"]').forEach((el) => {
              const t = el.textContent?.trim();
              if (t) candidates.push(t);
            });
            // Last resort: first ~200 chars of the card
            const cardText = (profileCard.innerText || '').trim();
            if (cardText) candidates.push(cardText.slice(0, 200));

            // A [login] anywhere beats the Discord handle, which is often shorter
            let username = candidates.map(findBracketLogin).find(Boolean) || null;
            let anchorEl = usernameElement || profileCard;
            for (const candidate of candidates) {
              if (username) break;
              debugLog(`Trying profile card candidate: ${candidate}`);
              username = extract42Login(candidate);
            }

            if (username) {
              debugLog(`Extracted 42 login: ${username}`);
              chrome.runtime.sendMessage(
                { action: 'fetchUserProfile', username },
                (response) => {
                  if (chrome.runtime.lastError) {
                    console.log('42 Profile Hover:', chrome.runtime.lastError.message);
                    return;
                  }
                  if (response && response.success && response.data) {
                    debugLog(`Received data for ${username}`);
                    showCard(response.data, anchorEl);
                  } else if (response && response.error) {
                    console.log(`42 Profile Hover: ${response.error}`);
                  }
                }
              );
            } else {
              debugLog('Could not extract a 42 login from Discord profile card');
            }
            
            // Process only the first detected profile card to avoid duplicates
            break;
          }
        }
      }
    }
    
    // Check for removed nodes (Discord profile card disappearing)
    if (mutation.type === 'childList' && mutation.removedNodes.length > 0) {
      for (const node of mutation.removedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          // Check if the removed node is a Discord profile card
          let isDiscordCard = false;
          
          if (node.matches) {
            // Check if the node itself matches any of our selectors
            for (const selector of DISCORD_PROFILE_CARD_SELECTORS) {
              if (node.matches(selector)) {
                isDiscordCard = true;
                break;
              }
            }
          }
          
          // Also check if the node contains any profile card elements
          if (!isDiscordCard && node.querySelector) {
            for (const selector of DISCORD_PROFILE_CARD_SELECTORS) {
              if (node.querySelector(selector)) {
                isDiscordCard = true;
                break;
              }
            }
          }
          
          // If a Discord profile card was removed and our card is visible, remove ours too
          if (isDiscordCard && cardVisible && !document.querySelector('.tooltip-42[data-hover]')) {
            debugLog('Discord profile card removed, removing 42 profile card');
            removeCard();
            break;
          }
        }
      }
    }
  }
});

// Start observing the document for Discord profile cards
function startProfileCardObserver() {
  debugLog('Starting Discord profile card observer');
  profileCardObserver.observe(document.body, {
    childList: true,
    subtree: true
  });
}

// Initialize when DOM is fully loaded
document.addEventListener('DOMContentLoaded', () => {
  debugLog('DOM fully loaded, initializing profile card observer');
  startProfileCardObserver();
  setupClickListener();
});

// If document is already loaded, start observing immediately
if (document.readyState === 'complete' || document.readyState === 'interactive') {
  debugLog('Document already loaded, starting observer immediately');
  startProfileCardObserver();
  setupClickListener();
}

// Set up click listener to detect clicks outside Discord cards
function setupClickListener() {
  document.addEventListener('click', (event) => {
    // If our card is visible, check if the click is outside of Discord cards and our card
    if (cardVisible) {
      const ourCard = document.querySelector('.tooltip-42');
      // Keep the card (and let its links work) when the click is inside it
      if (ourCard && ourCard.contains(event.target)) return;
      
      // Check if any Discord profile card is visible
      let discordCardVisible = false;
      for (const selector of DISCORD_PROFILE_CARD_SELECTORS) {
        if (document.querySelector(selector)) {
          discordCardVisible = true;
          break;
        }
      }
      
      // If Discord's card is gone but ours is still visible, remove ours
      if (!discordCardVisible && ourCard) {
        debugLog('Click detected outside, Discord card gone, removing our card');
        removeCard();
      }
      // If user clicked outside our card directly, check if it should be removed
      else if (ourCard && !ourCard.contains(event.target)) {
        // Also check if the click was inside a Discord card
        let clickedInDiscordCard = false;
        for (const selector of DISCORD_PROFILE_CARD_SELECTORS) {
          const discordCards = document.querySelectorAll(selector);
          for (const card of discordCards) {
            if (card.contains(event.target)) {
              clickedInDiscordCard = true;
              break;
            }
          }
          if (clickedInDiscordCard) break;
        }
        
        // If clicked outside both Discord card and our card, remove our card
        if (!clickedInDiscordCard) {
          debugLog('Click detected outside both cards, removing our card');
          removeCard();
        }
      }
    }
  });
}

// Check for Discord usernames and mentions - modified to detect more elements
document.addEventListener('click', (event) => {
  debugLog("Click detected");
  cancelPendingHover();

  if (event.target.closest('.tooltip-42')) return;
  
  // Try to find a username element among ancestors
  let usernameElement = null;
  
  // Try each of our selectors to find a username element
  for (const selector of DISCORD_USERNAME_SELECTORS) {
    const element = event.target.closest(selector);
    if (element) {
      usernameElement = element;
      debugLog(`Found username element with selector: ${selector}`);
      break;
    }
  }
  
  // If no username element found using selectors, check if the clicked element itself might be relevant
  if (!usernameElement) {
    const text = event.target.textContent?.trim();
    if (text && text.length > 0 && (text.includes('[') || /^[a-z0-9-_]+$/i.test(text))) {
      usernameElement = event.target;
      debugLog(`Using clicked element directly: ${text}`);
    }
  }
  
  if (!usernameElement) {
    // If we're not clicking on a username element and not clicking on our card,
    // remove any existing card
    if (!event.target.closest('.tooltip-42')) {
      removeCard();
    }
    return;
  }
  
  // Get text content
  let discordName = usernameElement.textContent.trim();
  
  // Remove Discord mention formatting if present
  discordName = discordName.replace(/^<@!?&?(\d+)>$/, '').trim();
  debugLog(`Detected Discord name: ${discordName}`);
  
  // Extract 42 login from the Discord name
  const username = extract42Login(discordName);
  
  if (username) {
    debugLog(`Extracted 42 login: ${username}`);
    currentSelectedElement = usernameElement;
    
    // Immediately fetch and show the profile
    chrome.runtime.sendMessage(
      { action: 'fetchUserProfile', username },
      (response) => {
        if (chrome.runtime.lastError) {
          console.log('42 Profile Hover:', chrome.runtime.lastError.message);
          return;
        }
        if (response && response.success && response.data) {
          debugLog(`Received data for ${username}`);
          showCard(response.data, usernameElement);
        } else if (response && response.error) {
          console.log(`42 Profile Hover: ${response.error}`);
        }
      }
    );
  } else {
    debugLog(`No valid 42 login found in: ${discordName}`);
  }
});

// Function to remove the card
function removeCard() {
  const card = document.querySelector('.tooltip-42');
  if (card) {
    card.remove();
    cardVisible = false;
    // Also clear the visibility checker
    clearVisibilityChecker();
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

function buildProjectRows(user) {
  const rows = [
    ...(user.current_projects || []).map((p) => ({ ...p, state: 'active', mark: 'in progress' })),
    ...(user.recent_projects || []).map((p) => ({ ...p, state: p.validated ? 'passed' : 'failed' })),
  ];
  return rows
    .map(
      (project) => `<li class="project ${project.state}">
        <span class="project-name">${escapeHtml(project.name)}</span>
        <span class="project-mark">${escapeHtml(project.mark ?? '–')}</span>
      </li>`
    )
    .join('');
}

// Everything that comes from the API is escaped before it reaches innerHTML
function buildCardMarkup(user) {
  const level = Number(user.level) || 0;
  const percentage = Math.round((level % 1) * 100);
  const pool = [user.pool_month, user.pool_year].filter(Boolean).join(' ');
  const daysLeft = user.blackholed_at
    ? Math.ceil((Date.parse(user.blackholed_at) - Date.now()) / 86400000)
    : 0;

  const meta = [user.staff ? 'Staff' : null, user.alumni ? 'Alumni' : null, user.grade, user.campus]
    .filter(Boolean)
    .map((item) => `<span>${escapeHtml(item)}</span>`)
    .join('');

  const facts = [
    ['Evaluation points', user.correction_point ?? 0],
    ['Wallet', `${user.wallet ?? 0} ₳`],
    ['Projects validated', user.validated_count],
    ['Pool', pool.charAt(0).toUpperCase() + pool.slice(1)],
    ['Blackhole', daysLeft > 0 ? `${daysLeft} days` : null],
  ]
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(
      ([label, value]) => `<div class="fact ${
        label === 'Blackhole' && daysLeft < 30 ? 'urgent' : ''
      }"><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`
    )
    .join('');

  const skills = (user.skills || [])
    .map(
      (skill) => `<li class="skill"><span>${escapeHtml(skill.name)}</span><span class="num">${Number(skill.level).toFixed(2)}</span></li>`
    )
    .join('');

  const projects = buildProjectRows(user);
  const intraUrl = escapeHtml(user.intra_url);

  return `
    <div class="card-header">
      <div class="img-placeholder">Loading...</div>
      <div class="user-info">
        <div class="identity">
          <strong><a href="${intraUrl}" target="_blank" rel="noopener">${escapeHtml(user.display_name || user.login)}</a></strong>
          <span class="presence ${user.location ? 'online' : ''}">${escapeHtml(user.location || 'Away')}</span>
        </div>
        <span class="login">${escapeHtml(user.login)}</span>
        <span class="chips">${meta}</span>
      </div>
      <button type="button" class="close-button" aria-label="Close">×</button>
    </div>
    <div class="tooltip-details">
      <div class="level">
        <div class="level-row">
          <span>Level <span class="num">${level.toFixed(2)}</span></span>
          <span class="muted">${escapeHtml(user.cursus_name)}</span>
        </div>
        <div class="level-progress-container">
          <div class="level-progress-bar" data-percentage="${percentage}" style="width: 0%;"></div>
        </div>
      </div>
      <dl>${facts}</dl>
      ${buildSection('Projects', projects && `<ul>${projects}</ul>`)}
      ${buildSection('Top skills', skills && `<ul>${skills}</ul>`)}
    </div>
    <div class="card-actions">
      <a href="${intraUrl}" target="_blank" rel="noopener" class="profile-link">Open on intra</a>
      ${user.email ? `<a href="mailto:${escapeHtml(user.email)}" class="profile-link secondary" title="${escapeHtml(user.email)}">Email</a>` : ''}
    </div>
  `;
}

function buildSection(title, body) {
  return body ? `<section><h4>${title}</h4>${body}</section>` : '';
}

// The coalition needs its own API request, so it is added once the card is up
function showCoalition(card, user) {
  function apply(coalition) {
    if (!coalition || !/^#[0-9a-f]{3,8}$/i.test(coalition.color || '')) return;
    card.style.setProperty('--accent', coalition.color);
    const chip = document.createElement('span');
    chip.className = 'chip coalition-tag';
    chip.textContent = coalition.name;
    card.querySelector('.chips')?.prepend(chip);
  }

  if (user.coalition !== undefined) {
    apply(user.coalition);
    return;
  }
  if (!user.id) return;
  chrome.runtime.sendMessage({ action: 'fetchCoalition', userId: user.id }, (response) => {
    if (chrome.runtime.lastError || !response?.success) return;
    user.coalition = response.coalition;
    apply(user.coalition);
  });
}

// Function to show card with user data
function showCard(userData, targetElement, { fromHover = false } = {}) {
  debugLog("Showing card for: " + userData.login);
  
  // Remove any existing card
  removeCard();
  
  // Ensure we have the required data
  if (!userData || !userData.login) {
    debugLog("No valid user data received");
    return;
  }
  
  // Create the card element
  const card = document.createElement('div');
  card.className = 'tooltip-42 card-style';
  if (fromHover) {
    card.dataset.hover = 'true';
    card.addEventListener('mouseenter', cancelHide);
    card.addEventListener('mouseleave', scheduleHide);
  }

  const cardContent = buildCardMarkup(userData);

  card.innerHTML = cardContent;
  
  showCoalition(card, userData);

  // Position card based on available space
  function positionCard(card, targetRect, discordPopout) {
    // Get actual card dimensions after it's in the DOM
    const cardRect = card.getBoundingClientRect();
    const cardHeight = cardRect.height;
    const cardWidth = cardRect.width;
    
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    
    // Default position values
    let top, left;
    
    if (discordPopout) {
      // Position relative to Discord's popout
      const popoutRect = discordPopout.getBoundingClientRect();
      
      // Horizontal positioning - try right side first with 8px margin
      left = popoutRect.right + 8;
      
      // If card would go off-screen horizontally, try left side
      if (left + cardWidth > viewportWidth - 10) {
        left = Math.max(10, popoutRect.left - cardWidth - 8);
      }
      
      // Vertical positioning - align to popout top by default
      top = popoutRect.top;
      
      // Ensure the card is fully visible vertically
      if (top + cardHeight > viewportHeight - 10) {
        // If the card would go below the viewport, adjust top position
        // Use min to ensure we don't position above the viewport
        top = Math.max(10, Math.min(top, viewportHeight - cardHeight - 10));
      }
    } else {
      // Fallback positioning relative to target element
      
      // Horizontal positioning - try right side with 8px margin
      left = targetRect.right + 8;
      
      // If that puts the card off-screen, try left side
      if (left + cardWidth > viewportWidth - 10) {
        left = Math.max(10, targetRect.left - cardWidth - 8);
      }
      
      // Vertical positioning relative to target
      // Place card centered on target vertically when possible
      const targetCenter = targetRect.top + (targetRect.height / 2);
      top = targetCenter - (cardHeight / 2);
      
      // Adjust if card would go outside viewport
      if (top < 10) {
        top = 10; // Keep margin from top
      } else if (top + cardHeight > viewportHeight - 10) {
        top = Math.max(10, viewportHeight - cardHeight - 10);
      }
    }
    
    // Apply position
    card.style.position = 'fixed';
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
    
    debugLog(`Positioned card at ${left}px, ${top}px (card: ${cardWidth}x${cardHeight}px)`);
  }

  // Get target element position
  const targetRect = targetElement.getBoundingClientRect();
  
  // Find Discord's user popout if it exists (expanded selectors)
  const discordSelectors = [
    '[class*="userPopout"]', 
    '[class*="userPopoutContainer"]', 
    '[class*="profilePanel"]',
    '[class*="layerContainer"] [role="dialog"]',
    '[aria-label*="User Profile"]',
    '.userProfileInner',
    '.userProfileOuter',
    '[class*="profile"]',
    '.root_a787bc',
    '.profilePanel'
  ];
  
  let discordPopout = null;
  // A hover card sits next to the hovered name, not next to a Discord popout
  for (const selector of fromHover ? [] : discordSelectors) {
    const elements = document.querySelectorAll(selector);
    if (elements && elements.length > 0) {
      // Use the most recently added one (likely the active profile)
      discordPopout = elements[elements.length - 1];
      debugLog(`Discord popout found with selector: ${selector}`);
      break;
    }
  }
  
  debugLog(`Discord popout found: ${discordPopout !== null}`);
  
  // Add to DOM before positioning so we can get actual dimensions
  document.body.appendChild(card);
  cardVisible = true;
  
  // Position the card after it's added to DOM
  positionCard(card, targetRect, discordPopout);
  
  // Add animation for progress bar
  setTimeout(() => {
    const progressBar = card.querySelector('.level-progress-bar');
    if (progressBar) {
      // Get the stored percentage
      const targetPercentage = progressBar.getAttribute('data-percentage') || '0';
      
      // Force a reflow to ensure the animation works
      void progressBar.offsetWidth;
      
      // Then animate to the actual percentage
      progressBar.style.transition = 'width 0.6s cubic-bezier(0.06, 0.67, 0.37, 0.99)';
      progressBar.style.width = `${targetPercentage}%`;
    }
  }, 50);
  
  // Add click handler for close button
  const closeButton = card.querySelector('.close-button');
  if (closeButton) {
    closeButton.addEventListener('click', (e) => {
      e.stopPropagation();
      removeCard();
    });
  }
  
  // Prefer SW-proxied data URL (Discord CSP blocks cdn.intra.42.fr <img>)
  const imgElement = document.createElement('img');
  imgElement.alt = userData.login;
  imgElement.className = 'user-avatar';
  imgElement.referrerPolicy = 'no-referrer';


  function showInitialsFallback() {
    const placeholder = card.querySelector('.img-placeholder');
    if (placeholder) {
      const login = userData.login || '?';
      placeholder.textContent = login.slice(0, 2).toUpperCase();
      placeholder.classList.add('img-fallback-initials');
    }
  }

  // Initials show at once; the photo replaces them when it arrives. Discord's
  // CSP blocks cdn.intra.42.fr, so the service worker returns a data URL.
  function showAvatar(dataUrl) {
    imgElement.onload = () => {
      card.querySelector('.img-placeholder')?.replaceWith(imgElement);
    };
    imgElement.src = dataUrl;
  }

  showInitialsFallback();
  if (userData.image_data_url) {
    showAvatar(userData.image_data_url);
  } else if (userData.possible_image_urls?.length) {
    chrome.runtime.sendMessage(
      { action: 'fetchAvatar', urls: userData.possible_image_urls },
      (response) => {
        if (chrome.runtime.lastError || !response?.dataUrl) return;
        userData.image_data_url = response.dataUrl;
        showAvatar(response.dataUrl);
      }
    );
  }
  
  // Start a periodic check to ensure our card is removed if Discord's card is gone.
  // Hover cards have no Discord popout and close on mouse leave instead.
  if (!fromHover) {
    startVisibilityChecker();
  }
}

// Set up periodic check to make sure our card doesn't stay visible if Discord's card is gone
let visibilityCheckerId = null;

function startVisibilityChecker() {
  // Clear any existing checker
  clearVisibilityChecker();
  
  // Set up new checker
  visibilityCheckerId = setInterval(() => {
    if (cardVisible) {
      // Check if any Discord profile card is visible
      let discordCardVisible = false;
      for (const selector of DISCORD_PROFILE_CARD_SELECTORS) {
        if (document.querySelector(selector)) {
          discordCardVisible = true;
          break;
        }
      }
      
      // If Discord card is gone but ours is still visible, remove ours
      if (!discordCardVisible) {
        debugLog('Periodic check: Discord card gone, removing our card');
        removeCard();
      }
    } else {
      // If our card is not visible, no need to keep checking
      clearVisibilityChecker();
    }
  }, 500); // Check every 500ms
}

function clearVisibilityChecker() {
  if (visibilityCheckerId) {
    clearInterval(visibilityCheckerId);
    visibilityCheckerId = null;
  }
}

// ---- Hover -----------------------------------------------------------------

const HOVER_SHOW_DELAY_MS = 200;
const HOVER_HIDE_DELAY_MS = 300;
const FAILED_LOOKUP_TTL_MS = 60000;
const HOVER_NAME_SELECTOR =
  '[class*="username"], [class*="nickname"], [class*="mention"]';

const failedLookups = new Map();
const hoverProfiles = new Map();
let hoveredName = null;
let hoverShowTimer = null;
let hoverHideTimer = null;
let hoverRequestId = 0;

// Stricter than the click path, so passing the mouse over ordinary display
// names does not spend 42 API requests
function getHoverLogin(element) {
  const text = (element.textContent || '').trim();
  if (!text || text.length > 80) return null;

  const bracketLogin = findBracketLogin(text);
  if (bracketLogin) return bracketLogin;

  const plain = text.replace(/^@/, '');
  return isValid42Login(plain) ? plain : null;
}

function cancelPendingHover() {
  clearTimeout(hoverShowTimer);
  hoverRequestId += 1;
}

function cancelHide() {
  clearTimeout(hoverHideTimer);
}

function scheduleHide() {
  cancelHide();
  hoverHideTimer = setTimeout(() => {
    if (document.querySelector('.tooltip-42[data-hover]')) {
      removeCard();
    }
  }, HOVER_HIDE_DELAY_MS);
}

// Placeholder shown while loading, or the reason nothing could be loaded
function showStatusCard(login, element, errorMessage) {
  removeCard();

  const card = document.createElement('div');
  card.className = 'tooltip-42 card-style status-card';
  card.dataset.hover = 'true';
  card.setAttribute('role', 'status');
  card.addEventListener('mouseenter', cancelHide);
  card.addEventListener('mouseleave', scheduleHide);
  card.innerHTML = `
    <div class="card-header">
      <div class="img-placeholder img-fallback-initials"></div>
      <div class="user-info">
        <strong></strong>
        <span class="login"></span>
      </div>
    </div>
    <div class="tooltip-details"></div>`;

  card.querySelector('.img-placeholder').textContent = login.slice(0, 2).toUpperCase();
  card.querySelector('strong').textContent = login;
  card.querySelector('.login').textContent = errorMessage
    ? 'Profile unavailable'
    : 'Loading profile…';

  const details = card.querySelector('.tooltip-details');
  if (errorMessage) {
    details.textContent = errorMessage;
  } else {
    details.innerHTML = '<div class="skeleton-line"></div>'.repeat(4);
  }

  document.body.appendChild(card);
  cardVisible = true;

  const target = element.getBoundingClientRect();
  const { width, height } = card.getBoundingClientRect();
  let left = target.right + 8;
  if (left + width > window.innerWidth - 10) {
    left = Math.max(10, target.left - width - 8);
  }
  const centered = target.top + target.height / 2 - height / 2;
  const top = Math.max(10, Math.min(centered, window.innerHeight - height - 10));
  card.style.position = 'fixed';
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
}

function requestHoverCard(login, element) {
  // Never replace a card that was opened by a click
  if (document.querySelector('.tooltip-42:not([data-hover])')) return;
  cancelHide();

  const cached = hoverProfiles.get(login);
  if (cached) {
    showCard(cached, element, { fromHover: true });
    return;
  }

  const failure = failedLookups.get(login);
  if (failure && Date.now() - failure.at < FAILED_LOOKUP_TTL_MS) {
    showStatusCard(login, element, failure.message);
    return;
  }

  showStatusCard(login, element);
  const requestId = ++hoverRequestId;
  chrome.runtime.sendMessage(
    { action: 'fetchUserProfile', username: login },
    (response) => {
      const error =
        chrome.runtime.lastError?.message ||
        (response?.success && response.data ? null : response?.error || 'No response');

      if (error) {
        console.log(`42 Profile Hover: ${error}`);
        // A login prompt is not remembered, so hovering works right after login
        if (response?.code !== 'login_required') {
          failedLookups.set(login, { at: Date.now(), message: error });
        }
      } else {
        hoverProfiles.set(login, response.data);
      }

      // The mouse may have moved on while the profile was loading
      const stillWanted = document.querySelector('.tooltip-42.status-card');
      if (requestId !== hoverRequestId || !stillWanted || !element.isConnected) return;

      if (error) {
        showStatusCard(login, element, error);
      } else {
        showCard(response.data, element, { fromHover: true });
      }
    }
  );
}

document.addEventListener('mouseover', (event) => {
  if (event.target.closest('.tooltip-42')) return;

  const element = event.target.closest(HOVER_NAME_SELECTOR);
  if (hoveredName && hoveredName.contains(event.target)) return;

  if (hoveredName) {
    hoveredName = null;
    cancelPendingHover();
    scheduleHide();
  }

  if (!element) return;
  const login = getHoverLogin(element);
  if (!login) return;

  hoveredName = element;
  hoverShowTimer = setTimeout(
    () => requestHoverCard(login, element),
    HOVER_SHOW_DELAY_MS
  );
});

document.addEventListener('mouseout', (event) => {
  if (!hoveredName || hoveredName.contains(event.relatedTarget)) return;

  hoveredName = null;
  if (event.relatedTarget?.closest?.('.tooltip-42')) {
    clearTimeout(hoverShowTimer);
    return;
  }
  cancelPendingHover();
  scheduleHide();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    cancelPendingHover();
    removeCard();
  }
});
