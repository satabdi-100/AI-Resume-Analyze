from flask import Flask, request, jsonify
from flask_cors import CORS
import joblib
import numpy as np
import scipy.sparse as sp
import requests

app = Flask(__name__)
CORS(app)

def custom_tokenizer(text):
    return str(text).split(';')

model = joblib.load('career_model.pkl')
le_edu = joblib.load('le_edu.pkl')
le_target = joblib.load('le_target.pkl')
tfidf_skills = joblib.load('tfidf_skills.pkl')
tfidf_interests = joblib.load('tfidf_interests.pkl')

from dotenv import load_dotenv
import os

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")

if not GROQ_API_KEY:
    raise Exception("Groq API Key not found")

@app.route('/')
def home():
    return "Career Recommendation Backend is Running!"

@app.route('/predict', methods=['POST'])
def predict():
    try:
        data = request.json
        age = int(data['age'])
        education = data['education']
        skills = data['skills']
        interests = data['interests']

        edu_encoded = le_edu.transform([education])[0]
        skills_vec = tfidf_skills.transform([skills])
        interests_vec = tfidf_interests.transform([interests])

        X_numeric = np.array([[age, edu_encoded]])
        X_new = sp.hstack((X_numeric, skills_vec, interests_vec))

        predicted_label = model.predict(X_new)
        predicted_career = le_target.inverse_transform(predicted_label)[0]

        return jsonify({'status': 'success', 'recommended_career': predicted_career})

    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 400

@app.route('/analyze', methods=['POST'])
def analyze():
    try:
        data = request.json
        prompt = data['prompt']

        response = requests.post(
            'https://api.groq.com/openai/v1/chat/completions',
            headers={
                'Content-Type': 'application/json',
                'Authorization': f'Bearer {GROQ_API_KEY}'
            },
            json={
                'model': 'llama-3.3-70b-versatile',
                'max_tokens': 4000,
                'messages': [{'role': 'user', 'content': prompt}]
            }
        )

        result = response.json()
        
        if 'choices' in result:
            content = result['choices'][0]['message']['content']
            return jsonify({'content': [{'text': content}]})
        else:
            return jsonify({'error': result}), 400

    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 400

if __name__ == '__main__':
    app.run(debug=True, port=5000)

