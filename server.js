import express from 'express';
import { Client, Environment } from 'square';
import { OpenAI } from 'openai';
import dotenv from 'dotenv';

dotenv.config();
const app = express();
app.use(express.json());
app.use(express.static('public')); // Pour servir la page HTML

// Configuration de base (si tu utilises des variables d'environnement)
let squareAccessToken = process.env.SQUARE_ACCESS_TOKEN; 

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// 1. Route pour connecter / sauvegarder le token Squareup
app.post('/api/connect-square', (req, res) => {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token requis' });
    
    squareAccessToken = token; // Dans une vraie appli, on sauvegarde ça en base de données
    res.json({ success: true, message: 'Connecté à Square avec succès !' });
});

// 2. Route principale : Analyser le lien et créer le produit
app.post('/api/generate-product', async (req, res) => {
    const { productUrl } = req.body;

    if (!squareAccessToken) {
        return res.status(401).json({ error: 'Veuillez d\'abord connecter votre compte Squareup.' });
    }

    try {
        // Initialisation du client Square avec le token fourni
        const squareClient = new Client({
            accessToken: squareAccessToken,
            environment: Environment.Sandbox, // Change en 'Production' quand tu es prêt
        });

        // --- PARTIE IA / SCRAPING ---
        // Ici, on demande à l'IA d'imaginer ou d'extraire les infos (simulation)
        // Dans une version finale, tu combinerais un scraper (comme Puppeteer) + OpenAI
        const completion = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [
                { role: "system", content: "Tu es un assistant e-commerce. Extrais ou génère des informations de produit structurées en JSON (name, description, price) à partir de ce lien." },
                { role: "user", content: `Génère le produit pour ce lien : ${productUrl}` }
            ],
            response_format: { type: "json_object" }
        });

        const productData = JSON.parse(completion.choices[0].message.content);

        // --- ENVOI À SQUAREUP ---
        const { catalogApi } = squareClient;
        
        const response = await catalogApi.upsertCatalogObject({
            idempotencyKey: crypto.randomUUID(),
            object: {
                type: 'ITEM',
                id: '#new-item',
                itemData: {
                    name: productData.name || 'Produit Généré par IA',
                    description: productData.description || 'Généré automatiquement.',
                    variations: [
                        {
                            type: 'ITEM_VARIATION',
                            id: '#new-var',
                            itemVariationData: {
                                name: 'Taille Unique',
                                pricingType: 'FIXED_PRICING',
                                priceMoney: {
                                    amount: BigInt((productData.price || 10) * 100), // En centimes (ex: 10.00 € = 1000)
                                    currency: 'EUR'
                                }
                            }
                        }
                    ]
                }
            }
        });

        res.json({ success: true, item: response.result.catalogObject });

        } catch (error) {
        console.error("Erreur détaillée :", error);
        // Si c'est une erreur de l'API Square
        if (error.errors) {
            return res.status(500).json({ error: `Erreur Square: ${error.errors[0].detail}` });
        }
        // Si c'est une autre erreur (OpenAI, syntaxe, etc.)
        res.status(500).json({ error: `Détail de l'erreur: ${error.message}` });
    }

});

app.listen(3000, () => console.log('Serveur lancé sur http://localhost:3000'));
