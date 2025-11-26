import { Unit, Module, Collection } from '../types';

// Multiple CORS proxies for fallback reliability
const CORS_PROXIES = [
  { name: 'AllOrigins', url: 'https://api.allorigins.win/get?url=', parser: (data: any) => data.contents },
  { name: 'CorsProxy.io', url: 'https://corsproxy.io/?', parser: (data: any) => data },
  { name: 'CodeTabs', url: 'https://api.codetabs.com/v1/proxy?quest=', parser: (data: any) => data },
];

const REQUEST_TIMEOUT = 15000; // 15 seconds
const MAX_RETRIES = 2;
const RETRY_DELAY_BASE = 1000; // 1 second base delay

/**
 * Generates a unique ID (fallback for browsers without crypto.randomUUID)
 */
function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return generateId();
  }
  // Fallback UUID v4 generator
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

/**
 * Validates if a URL is a valid Microsoft Learn URL
 */
export function validateMsLearnUrl(url: string): { valid: boolean; type: 'path' | 'module' | null; error?: string } {
  try {
    const urlObj = new URL(url);
    
    if (!urlObj.hostname.includes('learn.microsoft.com')) {
      return { valid: false, type: null, error: 'URL must be from learn.microsoft.com' };
    }
    
    if (!urlObj.pathname.includes('/training/')) {
      return { valid: false, type: null, error: 'URL must be a training path or module' };
    }
    
    const isPath = urlObj.pathname.includes('/paths/');
    const isModule = urlObj.pathname.includes('/modules/');
    
    if (!isPath && !isModule) {
      return { valid: false, type: null, error: 'URL must contain /paths/ or /modules/' };
    }
    
    return { valid: true, type: isPath ? 'path' : 'module' };
  } catch {
    return { valid: false, type: null, error: 'Invalid URL format' };
  }
}

/**
 * Normalizes a Microsoft Learn URL (removes query params, hash, ensures trailing slash for paths)
 */
function normalizeUrl(url: string, ensureTrailingSlash = true): string {
  try {
    const urlObj = new URL(url);
    urlObj.search = '';
    urlObj.hash = '';
    let normalized = urlObj.href;
    
    if (ensureTrailingSlash && !normalized.endsWith('/')) {
      normalized += '/';
    }
    
    return normalized;
  } catch {
    return url;
  }
}

/**
 * Fetches with timeout support
 */
async function fetchWithTimeout(url: string, timeout: number): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  
  try {
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

/**
 * Fetches HTML content with retry logic and multiple proxy fallbacks
 */
async function fetchHtml(url: string, onProgress?: (msg: string) => void): Promise<string> {
  const timestamp = new Date().getTime();
  let lastError: Error | null = null;
  const totalProxies = CORS_PROXIES.length;
  
  for (let proxyIndex = 0; proxyIndex < CORS_PROXIES.length; proxyIndex++) {
    const proxy = CORS_PROXIES[proxyIndex];
    
    if (onProgress) {
      onProgress(`🔗 Connecting via ${proxy.name} proxy (${proxyIndex + 1}/${totalProxies})...`);
    }
    
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        if (attempt > 1 && onProgress) {
          onProgress(`🔄 Retry ${attempt}/${MAX_RETRIES} on ${proxy.name}...`);
        }
        
        const proxyUrl = `${proxy.url}${encodeURIComponent(url)}&t=${timestamp}`;
        
        const response = await fetchWithTimeout(proxyUrl, REQUEST_TIMEOUT);
        
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        // Handle different proxy response formats
        const contentType = response.headers.get('content-type') || '';
        let html: string;
        
        if (contentType.includes('application/json')) {
          const data = await response.json();
          html = proxy.parser(data);
        } else {
          html = await response.text();
        }
        
        if (!html || html.length < 100) {
          throw new Error('Empty or invalid response');
        }
        
        if (onProgress) {
          onProgress(`✅ Successfully fetched via ${proxy.name}`);
        }
        
        return html;
        
      } catch (error) {
        lastError = error as Error;
        const errorMsg = (error as Error).message || 'Unknown error';
        
        // Don't retry on abort (timeout)
        if ((error as Error).name === 'AbortError') {
          if (onProgress) {
            onProgress(`⏱️ Timeout on ${proxy.name} (15s limit). Switching to next proxy...`);
          }
          break; // Try next proxy
        }
        
        if (onProgress) {
          onProgress(`⚠️ ${proxy.name} failed: ${errorMsg}`);
        }
        
        // Exponential backoff for retries
        if (attempt < MAX_RETRIES) {
          const delay = RETRY_DELAY_BASE * Math.pow(2, attempt - 1);
          if (onProgress) {
            onProgress(`⏳ Waiting ${delay / 1000}s before retry...`);
          }
          await new Promise(resolve => setTimeout(resolve, delay));
        } else if (proxyIndex < CORS_PROXIES.length - 1) {
          if (onProgress) {
            onProgress(`🔀 ${proxy.name} exhausted. Switching to ${CORS_PROXIES[proxyIndex + 1].name}...`);
          }
        }
      }
    }
  }
  
  throw new Error(`All ${totalProxies} proxies failed. Last error: ${lastError?.message}`);
}

/**
 * Parses HTML string into Document
 */
function parseDoc(html: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

/**
 * Extracts the best title from a document
 */
function extractTitle(doc: Document, fallback: string = 'Unknown'): string {
  // Try multiple selectors in order of preference
  const selectors = [
    'h1.title',
    'h1[data-bi-name="title"]',
    'h1',
    'meta[property="og:title"]',
    'title'
  ];
  
  for (const selector of selectors) {
    const element = doc.querySelector(selector);
    if (element) {
      const text = selector.startsWith('meta') 
        ? element.getAttribute('content') 
        : element.textContent;
      if (text?.trim()) {
        return text.trim();
      }
    }
  }
  
  return fallback;
}

/**
 * Gets the main content area from a document with multiple fallbacks
 */
function getContentArea(doc: Document): Element {
  const selectors = [
    '#unit-list',
    '[data-bi-name="unit-list"]',
    '.unit-list',
    '#main-column',
    '[role="main"]',
    'main',
    '#main',
    '.main-content',
    'article',
  ];
  
  for (const selector of selectors) {
    const element = doc.querySelector(selector);
    if (element) {
      return element;
    }
  }
  
  return doc.body;
}

/**
 * Comprehensive exclusion check for unit links
 */
function shouldExcludeUnit(text: string, url: string): boolean {
  const lowerText = text.toLowerCase().trim();
  const lowerUrl = url.toLowerCase();
  
  // Navigation elements
  const navPatterns = [
    'next', 'previous', 'skip to main content', 'skip to content',
    'back to top', 'go to', 'navigate to'
  ];
  
  if (navPatterns.some(p => lowerText === p || lowerText.startsWith(p + ' '))) {
    return true;
  }
  
  // End matter - exact matches
  const exactExclusions = [
    'summary',
    'check your knowledge',
    'knowledge check',
    'module assessment',
    'unit assessment',
    'review',
    'test your knowledge'
  ];
  
  if (exactExclusions.includes(lowerText)) {
    return true;
  }
  
  // End matter - prefix matches
  const prefixExclusions = [
    'exercise -',
    'exercise:',
    'exercise ',
    'lab -',
    'lab:',
    'lab ',
    'hands-on',
    'assessment'
  ];
  
  if (prefixExclusions.some(p => lowerText.startsWith(p))) {
    return true;
  }
  
  // URL-based exclusions (some units might have generic link text)
  const urlExclusions = [
    '/knowledge-check',
    '/check-your-knowledge',
    '/summary',
    '/assessment',
    '/review'
  ];
  
  if (urlExclusions.some(p => lowerUrl.includes(p))) {
    return true;
  }
  
  // Empty or too short text (likely not a real unit)
  if (lowerText.length < 3) {
    return true;
  }
  
  return false;
}

/**
 * Parses a Module page to extract all Unit URLs
 */
export async function parseModulePage(
  moduleUrl: string, 
  onProgress?: (msg: string) => void
): Promise<Module> {
  try {
    const normalizedUrl = normalizeUrl(moduleUrl);
    const html = await fetchHtml(moduleUrl, onProgress);
    const doc = parseDoc(html);

    const title = extractTitle(doc, 'Unknown Module');
    const contentArea = getContentArea(doc);
    const links = Array.from(contentArea.querySelectorAll('a'));
    
    const units: Unit[] = [];
    const uniqueUrls = new Set<string>();
    const baseUrlLower = normalizedUrl.replace(/\/$/, '').toLowerCase();

    for (const link of links) {
      const rawHref = link.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) {
        continue;
      }

      let fullUrl: string;
      try {
        fullUrl = new URL(rawHref, normalizedUrl).href;
      } catch {
        continue;
      }

      const cleanUrl = normalizeUrl(fullUrl, false);
      const cleanUrlLower = cleanUrl.toLowerCase();

      // Must be a sub-path of the module (a unit page)
      const isSubPage = cleanUrlLower.startsWith(baseUrlLower + '/') && 
                        cleanUrlLower !== baseUrlLower &&
                        cleanUrlLower !== baseUrlLower + '/';
      
      // Additional check: should be a direct child path (not nested deeper)
      const relativePath = cleanUrl.slice(normalizedUrl.length);
      const pathSegments = relativePath.split('/').filter(Boolean);
      const isDirectChild = pathSegments.length === 1;

      if (isSubPage && isDirectChild && !uniqueUrls.has(cleanUrl)) {
        const text = link.textContent?.trim() || link.innerText?.trim() || '';
        
        if (text && !shouldExcludeUnit(text, cleanUrl)) {
          uniqueUrls.add(cleanUrl);
          units.push({
            id: `unit-${generateId()}`,
            title: text,
            url: cleanUrl,
          });
        }
      }
    }

    return {
      id: generateId(),
      title,
      url: moduleUrl,
      units
    };
    
  } catch (error) {
    console.error(`Error parsing module ${moduleUrl}:`, error);
    throw error;
  }
}

/**
 * Parses a Learning Path page to extract all Module URLs
 */
async function parseLearningPath(
  pathUrl: string, 
  onProgress?: (msg: string) => void
): Promise<{ title: string; moduleUrls: string[] }> {
  const normalizedUrl = normalizeUrl(pathUrl);
  const html = await fetchHtml(pathUrl, onProgress);
  const doc = parseDoc(html);

  const title = extractTitle(doc, 'Unknown Learning Path');
  const contentArea = getContentArea(doc);
  const links = Array.from(contentArea.querySelectorAll('a'));
  
  const moduleUrls = new Map<string, number>(); // URL -> order found

  for (const link of links) {
    const href = link.getAttribute('href');
    if (!href) continue;
    
    // Check if it's a module link
    if (href.includes('/modules/')) {
      try {
        const fullUrl = new URL(href, normalizedUrl).href;
        
        if (fullUrl.includes('/modules/')) {
          const cleanUrl = normalizeUrl(fullUrl, true);
          
          // Store with order to maintain sequence
          if (!moduleUrls.has(cleanUrl)) {
            moduleUrls.set(cleanUrl, moduleUrls.size);
          }
        }
      } catch {
        // Invalid URL, skip
      }
    }
  }

  // Sort by order found to maintain learning path sequence
  const sortedUrls = Array.from(moduleUrls.entries())
    .sort((a, b) => a[1] - b[1])
    .map(([url]) => url);

  return { title, moduleUrls: sortedUrls };
}

/**
 * Main Entry Point: Scrapes a Microsoft Learn URL (Path or Module)
 */
export async function scrapeMsLearn(
  url: string, 
  onProgress?: (msg: string) => void
): Promise<Collection> {
  // Validate URL first
  const validation = validateMsLearnUrl(url);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid URL');
  }
  
  const isPath = validation.type === 'path';
  
  if (isPath) {
    if (onProgress) onProgress("📚 Detected Learning Path. Starting extraction...");
    
    const { title, moduleUrls } = await parseLearningPath(url, onProgress);
    
    if (moduleUrls.length === 0) {
      throw new Error('No modules found in the learning path. The page structure may have changed.');
    }
    
    if (onProgress) onProgress(`📋 Found ${moduleUrls.length} modules in "${title}". Now fetching units from each...`);
    
    const modules: Module[] = [];
    const errors: string[] = [];
    
    // Process modules sequentially for clearer progress (can be batched for speed)
    for (let i = 0; i < moduleUrls.length; i++) {
      const mUrl = moduleUrls[i];
      const moduleIndex = i + 1;
      
      try {
        if (onProgress) {
          onProgress(`📖 [${moduleIndex}/${moduleUrls.length}] Fetching module: ${getModuleSlug(mUrl)}...`);
        }
        
        const moduleData = await parseModulePage(mUrl, onProgress);
        modules.push(moduleData);
        
        if (onProgress) {
          onProgress(`✅ [${moduleIndex}/${moduleUrls.length}] Got ${moduleData.units.length} units from "${moduleData.title}"`);
        }
        
      } catch (e) {
        const errorMsg = `Module ${moduleIndex}: ${(e as Error).message}`;
        errors.push(errorMsg);
        console.warn(`Failed to load module: ${mUrl}`, e);
        
        if (onProgress) {
          onProgress(`❌ [${moduleIndex}/${moduleUrls.length}] Failed to load module. Continuing...`);
        }
        
        // Return a placeholder module on error
        modules.push({
          id: generateId(),
          title: `Module ${moduleIndex} (failed to load)`,
          url: mUrl,
          units: []
        } as Module);
      }
      
      // Small delay between modules to be respectful to the server
      if (i < moduleUrls.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }
    
    const totalUnits = modules.reduce((sum, m) => sum + m.units.length, 0);
    
    if (onProgress) {
      if (errors.length > 0) {
        onProgress(`⚠️ Done! Extracted ${totalUnits} units from ${modules.length} modules (${errors.length} failed)`);
      } else {
        onProgress(`🎉 Done! Successfully extracted ${totalUnits} units from ${modules.length} modules!`);
      }
    }

    return {
      id: generateId(),
      title,
      url,
      type: 'learning_path',
      modules
    };

  } else {
    // Single Module
    if (onProgress) onProgress("📖 Detected single module. Fetching units...");
    
    const moduleData = await parseModulePage(url, onProgress);
    
    if (onProgress) {
      onProgress(`🎉 Done! Found ${moduleData.units.length} units in "${moduleData.title}"!`);
    }
    
    return {
      id: generateId(),
      title: moduleData.title,
      url,
      type: 'module',
      modules: [moduleData]
    };
  }
}

/**
 * Helper to extract module slug from URL for display
 */
function getModuleSlug(url: string): string {
  try {
    const match = url.match(/\/modules\/([^\/]+)/);
    return match ? match[1].replace(/-/g, ' ').slice(0, 40) : 'unknown';
  } catch {
    return 'unknown';
  }
}
