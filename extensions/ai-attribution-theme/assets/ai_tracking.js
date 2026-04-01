(function() {
  'use strict';

  var STORAGE_KEY = 'ai_attribution_utm';
  var UTM_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

  var SAFE_UTM_REGEX = /^[a-zA-Z0-9_-]+$/;

  function sanitizeUtmValue(value) {
    if (!value || typeof value !== 'string') {
      return null;
    }
    if (!SAFE_UTM_REGEX.test(value)) {
      console.warn('[AI Attribution] Rejected unsafe UTM value:', value.substring(0, 20));
      return null;
    }
    return value;
  }

  function extractUtmParams() {
    var params = {};
    var urlParams = new URLSearchParams(window.location.search);
    
    UTM_PARAMS.forEach(function(param) {
      var rawValue = urlParams.get(param);
      var safeValue = sanitizeUtmValue(rawValue);
      if (safeValue) {
        params[param] = safeValue;
      }
    });
    
    return Object.keys(params).length > 0 ? params : null;
  }

  function storeUtmParams(params) {
    if (!params) return;
    
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(params));
    } catch (e) {
      console.warn('[AI Attribution] Failed to store UTM params:', e);
    }
  }

  function getStoredUtmParams() {
    try {
      var stored = sessionStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch (e) {
      console.warn('[AI Attribution] Failed to retrieve UTM params:', e);
      return null;
    }
  }

  function isAiAttributed(params) {
    return params && params.utm_source === 'ai_agent';
  }

  function buildCartAttributes(utmParams) {
    var attributes = {};
    
    if (utmParams.utm_source) {
      attributes['ai_attribution_source'] = utmParams.utm_source;
    }
    if (utmParams.utm_medium) {
      attributes['ai_attribution_medium'] = utmParams.utm_medium;
    }
    if (utmParams.utm_campaign) {
      attributes['ai_attribution_campaign'] = utmParams.utm_campaign;
    }
    if (utmParams.utm_term) {
      attributes['ai_attribution_term'] = utmParams.utm_term;
    }
    if (utmParams.utm_content) {
      attributes['ai_attribution_content'] = utmParams.utm_content;
    }
    
    attributes['ai_attribution_timestamp'] = new Date().toISOString();
    
    return attributes;
  }

  function interceptFetch() {
    var originalFetch = window.fetch;
    
    window.fetch = function(url, options) {
      var urlString = typeof url === 'string' ? url : url.toString();
      
      if (urlString.includes('/cart/add.js') || urlString.includes('/cart/update.js')) {
        var utmParams = getStoredUtmParams();
        
        if (isAiAttributed(utmParams)) {
          options = options || {};
          
          var body;
          if (options.body) {
            try {
              body = typeof options.body === 'string' 
                ? JSON.parse(options.body) 
                : options.body;
            } catch (e) {
              body = {};
            }
          } else {
            body = {};
          }
          
          body.attributes = body.attributes || {};
          var aiAttributes = buildCartAttributes(utmParams);
          
          for (var key in aiAttributes) {
            if (aiAttributes.hasOwnProperty(key)) {
              body.attributes[key] = aiAttributes[key];
            }
          }
          
          options.body = JSON.stringify(body);
          
          if (!options.headers) {
            options.headers = {};
          }
          if (typeof options.headers.set === 'function') {
            options.headers.set('Content-Type', 'application/json');
          } else {
            options.headers['Content-Type'] = 'application/json';
          }
        }
      }
      
      return originalFetch.call(window, url, options);
    };
  }

  function interceptXHR() {
    var originalOpen = XMLHttpRequest.prototype.open;
    var originalSend = XMLHttpRequest.prototype.send;
    
    XMLHttpRequest.prototype.open = function(method, url) {
      this._aiAttrUrl = url;
      return originalOpen.apply(this, arguments);
    };
    
    XMLHttpRequest.prototype.send = function(body) {
      var url = this._aiAttrUrl || '';
      
      if (url.includes('/cart/add.js') || url.includes('/cart/update.js')) {
        var utmParams = getStoredUtmParams();
        
        if (isAiAttributed(utmParams) && body) {
          try {
            var parsedBody = typeof body === 'string' ? JSON.parse(body) : body;
            parsedBody.attributes = parsedBody.attributes || {};
            
            var aiAttributes = buildCartAttributes(utmParams);
            for (var key in aiAttributes) {
              if (aiAttributes.hasOwnProperty(key)) {
                parsedBody.attributes[key] = aiAttributes[key];
              }
            }
            
            body = JSON.stringify(parsedBody);
            this.setRequestHeader('Content-Type', 'application/json');
          } catch (e) {
            console.warn('[AI Attribution] Failed to inject attributes into XHR:', e);
          }
        }
      }
      
      return originalSend.call(this, body);
    };
  }

  function init() {
    var currentUtm = extractUtmParams();
    
    if (currentUtm) {
      storeUtmParams(currentUtm);
    }
    
    var storedUtm = getStoredUtmParams();
    
    if (isAiAttributed(storedUtm)) {
      interceptFetch();
      interceptXHR();
      
      console.info('[AI Attribution] Tracking active for AI agent session');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
