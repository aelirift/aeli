const BaseTTSProvider = require('./baseProvider');

/**
 * Azure Cognitive Services TTS Provider
 * Uses Microsoft's Azure Speech Services for text-to-speech synthesis
 */
class AzureTTSProvider extends BaseTTSProvider {
    constructor(config) {
        super(config);
        this.name = 'azure';
        this.subscriptionKey = config.api_key;
        this.region = config.region || 'eastus';
        this.baseUrl = config.url || `https://${this.region}.tts.speech.microsoft.com`;
        this.model = config.model || 'neural';

        // Azure TTS voices (Neural and Standard)
        this.defaultVoices = [
            { id: 'en-US-AriaNeural', name: 'Aria (US)', description: 'Friendly, optimistic female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-GuyNeural', name: 'Guy (US)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-JennyNeural', name: 'Jenny (US)', description: 'Friendly, helpful female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-DavisNeural', name: 'Davis (US)', description: 'Casual, friendly male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-AmberNeural', name: 'Amber (US)', description: 'Warm female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-AnaNeural', name: 'Ana (US)', description: 'Young female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-AndrewNeural', name: 'Andrew (US)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-AshleyNeural', name: 'Ashley (US)', description: 'Warm female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-BrandonNeural', name: 'Brandon (US)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-ChristopherNeural', name: 'Christopher (US)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-CoraNeural', name: 'Cora (US)', description: 'Warm female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-ElizabethNeural', name: 'Elizabeth (US)', description: 'Professional female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-EricNeural', name: 'Eric (US)', description: 'Casual male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-JacobNeural', name: 'Jacob (US)', description: 'Casual male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-JaneNeural', name: 'Jane (US)', description: 'Professional female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-JasonNeural', name: 'Jason (US)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-MichelleNeural', name: 'Michelle (US)', description: 'Warm female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-MonicaNeural', name: 'Monica (US)', description: 'Professional female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-NancyNeural', name: 'Nancy (US)', description: 'Friendly female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-RogerNeural', name: 'Roger (US)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-SaraNeural', name: 'Sara (US)', description: 'Friendly female voice', gender: 'female', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-SteffanNeural', name: 'Steffan (US)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-US-TonyNeural', name: 'Tony (US)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-US' },
            { id: 'en-GB-LibbyNeural', name: 'Libby (UK)', description: 'Friendly female voice', gender: 'female', type: 'Neural', locale: 'en-GB' },
            { id: 'en-GB-MaisieNeural', name: 'Maisie (UK)', description: 'Young female voice', gender: 'female', type: 'Neural', locale: 'en-GB' },
            { id: 'en-GB-RyanNeural', name: 'Ryan (UK)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-GB' },
            { id: 'en-GB-SoniaNeural', name: 'Sonia (UK)', description: 'Professional female voice', gender: 'female', type: 'Neural', locale: 'en-GB' },
            { id: 'en-GB-ThomasNeural', name: 'Thomas (UK)', description: 'Professional male voice', gender: 'male', type: 'Neural', locale: 'en-GB' },
            { id: 'en-US-AvaMultilingualNeural', name: 'Ava Multilingual (US)', description: 'Premium multilingual female voice', gender: 'female', type: 'Multilingual', locale: 'en-US' },
            { id: 'en-US-AndrewMultilingualNeural', name: 'Andrew Multilingual (US)', description: 'Premium multilingual male voice', gender: 'male', type: 'Multilingual', locale: 'en-US' },
            { id: 'en-US-EmmaMultilingualNeural', name: 'Emma Multilingual (US)', description: 'Premium multilingual female voice', gender: 'female', type: 'Multilingual', locale: 'en-US' },
            { id: 'en-US-BrianMultilingualNeural', name: 'Brian Multilingual (US)', description: 'Premium multilingual male voice', gender: 'male', type: 'Multilingual', locale: 'en-US' }
        ];
    }

    validateConfig() {
        return !!(this.subscriptionKey && this.region);
    }

    async synthesize(text, options = {}) {
        if (!this.validateConfig()) {
            throw new Error('Azure TTS configuration is invalid');
        }

        const sanitizedText = this.sanitizeText(text);
        if (!sanitizedText) {
            throw new Error('No text to synthesize after sanitization');
        }

        const maxLength = 10000;
        const truncatedText = sanitizedText.length > maxLength
            ? sanitizedText.substring(0, maxLength)
            : sanitizedText;

        const voiceName = options.voice || 'en-US-AriaNeural';
        const speed = Math.min(Math.max(options.speed || 1.0, 0.5), 2.0);

        const ssml = this.buildSSML(truncatedText, voiceName, speed);

        try {
            const response = await fetch(`${this.baseUrl}/cognitiveservices/v1`, {
                method: 'POST',
                headers: {
                    'Ocp-Apim-Subscription-Key': this.subscriptionKey,
                    'Content-Type': 'application/ssml+xml',
                    'X-Microsoft-OutputFormat': 'audio-24khz-160kbitrate-mono-mp3',
                    'User-Agent': 'AeliAI-AzureTTS'
                },
                body: ssml
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Azure TTS API error: ${response.status} - ${errorText}`);
            }

            const audioBuffer = Buffer.from(await response.arrayBuffer());
            return audioBuffer;

        } catch (error) {
            console.error('Azure TTS synthesis error:', error);
            throw error;
        }
    }

    buildSSML(text, voiceName, rate) {
        const escapedText = text
            .replace(/&/g, String.fromCharCode(38, 97, 109, 112, 59))
            .replace(/</g, String.fromCharCode(38, 108, 116, 59))
            .replace(/>/g, String.fromCharCode(38, 103, 116, 59))
            .replace(/"/g, String.fromCharCode(38, 113, 117, 111, 116, 59))
            .replace(/'/g, String.fromCharCode(38, 97, 112, 111, 115, 59));

        return `<?xml version="1.0" encoding="UTF-8"?>
<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">
    <voice name="${voiceName}">
        <prosody rate="${Math.round((rate - 1) * 100)}%">
            ${escapedText}
        </prosody>
    </voice>
</speak>`;
    }

    async getVoices() {
        try {
            const response = await fetch(`${this.baseUrl}/cognitiveservices/voices/list`, {
                method: 'GET',
                headers: {
                    'Ocp-Apim-Subscription-Key': this.subscriptionKey,
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Azure TTS API error: ${response.status} - ${errorText}`);
            }

            const voices = await response.json();

            if (!Array.isArray(voices)) {
                throw new Error('Invalid response format from Azure TTS API');
            }

            return voices.map(voice => ({
                id: voice.ShortName,
                name: voice.DisplayName || voice.ShortName,
                description: voice.LocalName || voice.DisplayName || voice.ShortName,
                gender: (voice.Gender || 'neutral').toLowerCase(),
                locale: voice.Locale,
                sampleRate: voice.SampleRateHertz,
                voiceType: voice.VoiceType,
                wordsPerMinute: voice.WordsPerMinute
            }));

        } catch (error) {
            console.error('Azure getVoices error:', error);
            return this.defaultVoices;
        }
    }

    getDefaultOptions() {
        return {
            speed: 1.0,
            pitch: 1.0,
            voice: 'en-US-AriaNeural'
        };
    }

    getAvailableRegions() {
        return [
            { id: 'eastus', name: 'East US', location: 'Virginia' },
            { id: 'eastus2', name: 'East US 2', location: 'Virginia' },
            { id: 'southcentralus', name: 'South Central US', location: 'Texas' },
            { id: 'westus2', name: 'West US 2', location: 'Washington' },
            { id: 'westus3', name: 'West US 3', location: 'Arizona' },
            { id: 'australiaeast', name: 'Australia East', location: 'New South Wales' },
            { id: 'southeastasia', name: 'Southeast Asia', location: 'Singapore' },
            { id: 'northeurope', name: 'North Europe', location: 'Ireland' },
            { id: 'westeurope', name: 'West Europe', location: 'Netherlands' },
            { id: 'uksouth', name: 'UK South', location: 'London' },
            { id: 'centralindia', name: 'Central India', location: 'Pune' },
            { id: 'japaneast', name: 'Japan East', location: 'Tokyo' },
            { id: 'koreacentral', name: 'Korea Central', location: 'Seoul' },
            { id: 'canadacentral', name: 'Canada Central', location: 'Toronto' },
            { id: 'francecentral', name: 'France Central', location: 'Paris' },
            { id: 'germanywestcentral', name: 'Germany West Central', location: 'Frankfurt' },
            { id: 'norwayeast', name: 'Norway East', location: 'Oslo' },
            { id: 'switzerlandnorth', name: 'Switzerland North', location: 'Zurich' },
            { id: 'uaenorth', name: 'UAE North', location: 'Dubai' },
            { id: 'brazilsouth', name: 'Brazil South', location: 'Sao Paulo' }
        ];
    }
}

module.exports = AzureTTSProvider;
