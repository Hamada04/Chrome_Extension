class BackgroundService {
  constructor() {
    this.API_URL = 'http://localhost:8000/api/v1';
    this.setupMessageListener();
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'generateSummary') {
        this.generateSummary(request.posts, sendResponse);
        return true; // Important for async response
      } else if (request.action === 'analyzeDistraction') {
        this.analyzeDistraction(request.ignoredPosts, sendResponse);
        return true; // Important for async response
      }
    });
  }

  async generateSummary(posts, sendResponse) {
    try {
      const postTexts = posts.map(post => post.text).filter(text => text.length > 0);
      
      if (postTexts.length === 0) {
        sendResponse({ success: false, error: 'No content to summarize' });
        return;
      }

      const summaryResult = await this.callSummarizationAPI(postTexts, 'summarize');
      
      if (summaryResult.success) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab) {
          chrome.tabs.sendMessage(tab.id, {
            action: 'showSummary',
            summary: summaryResult.summary,
            keyPoints: summaryResult.key_points || []
          }).catch(error => {
            console.log('Tab not ready for messaging');
          });
        }
        sendResponse({ success: true });
      } else {
        sendResponse({ success: false, error: summaryResult.error });
      }

    } catch (error) {
      console.error('Error generating summary:', error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async analyzeDistraction(ignoredPosts, sendResponse) {
    try {
      const ignoredTexts = ignoredPosts.map(post => post.text).filter(text => text.length > 0);
      
      if (ignoredTexts.length === 0) {
        sendResponse({ 
          success: true, 
          analysis: {
            summary: "لم يتم العثور على محتوى مشتت خلال هذه الجلسة",
            distractionLevel: "منخفض",
            topics: [],
            recommendation: "حافظ على تركيزك الحالي!"
          }
        });
        return;
      }

      const analysisResult = await this.callSummarizationAPI(ignoredTexts, 'analyze_distraction');
      
      if (analysisResult.success) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab) {
          chrome.tabs.sendMessage(tab.id, {
            action: 'showDistractionAnalysis',
            analysis: analysisResult.analysis
          }).catch(error => {
            console.log('Tab not ready for messaging');
          });
        }
        sendResponse({ success: true, analysis: analysisResult.analysis });
      } else {
        sendResponse({ success: false, error: analysisResult.error });
      }

    } catch (error) {
      console.error('Error analyzing distraction:', error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async callSummarizationAPI(texts, endpoint) {
    try {
      const response = await fetch(`${this.API_URL}/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          posts: texts,
          max_length: 150
        })
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      return await response.json();
      
    } catch (error) {
      console.error('API call failed:', error);
      return this.getFallbackResponse(endpoint, texts);
    }
  }

  getFallbackResponse(endpoint, texts) {
    if (endpoint === 'analyze_distraction') {
      return {
        success: true,
        analysis: {
          summary: `تم حظر ${texts.length} منشور مشتت خلال الجلسة. المحتوى يتضمن مواضيع متنوعة قد تسبب التشتت.`,
          distractionLevel: texts.length > 10 ? "عالٍ" : texts.length > 5 ? "متوسط" : "منخفض",
          topics: ["مواضيع متنوعة"],
          recommendation: texts.length > 10 ? "حاول تقليل وقت التصفح للتركيز أكثر" : "مستوى التركيز جيد"
        }
      };
    } else {
      return {
        success: true,
        summary: this.fallbackSummarization(texts.join('\n\n')),
        key_points: ["تم توليد الملخص محلياً"]
      };
    }
  }

  fallbackSummarization(text) {
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
    const importantSentences = sentences.slice(0, 3);
    return importantSentences.join('. ') + '.';
  }
}

new BackgroundService();