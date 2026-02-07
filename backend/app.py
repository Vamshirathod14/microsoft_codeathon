from flask import Flask, request, jsonify, session
from flask_cors import CORS
from flask_bcrypt import Bcrypt
from flask_jwt_extended import JWTManager, create_access_token, jwt_required, get_jwt_identity, get_jwt
import datetime
import numpy as np
from sklearn.neighbors import NearestNeighbors
import json
from functools import wraps

app = Flask(__name__)
app.config['SECRET_KEY'] = 'your-secret-key-here-change-in-production'
app.config['JWT_SECRET_KEY'] = 'jwt-secret-key-change-in-production'
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = datetime.timedelta(hours=2)

# Allow both candidate and admin ports
CORS(app, supports_credentials=True, origins=["http://localhost:5173", "http://localhost:5174"])
bcrypt = Bcrypt(app)
jwt = JWTManager(app)

# In-memory storage (replace with MongoDB in production)
candidates_db = {}
admins_db = {}
interviews_db = {}
questions_db = {
    'screening': [
        {
            'id': 'S1',
            'text': 'Tell me about yourself and your professional background.',
            'type': 'open-ended',
            'keywords': ['experience', 'skills', 'background', 'education'],
            'weight': 0.3
        },
        {
            'id': 'S2',
            'text': 'Why are you interested in this position?',
            'type': 'open-ended',
            'keywords': ['motivation', 'interest', 'goals', 'company'],
            'weight': 0.25
        },
        {
            'id': 'S3',
            'text': 'What are your salary expectations?',
            'type': 'open-ended',
            'keywords': ['salary', 'compensation', 'expectations'],
            'weight': 0.2
        },
        {
            'id': 'S4',
            'text': 'Are you available to start immediately?',
            'type': 'yes-no',
            'keywords': ['availability', 'start date'],
            'weight': 0.25
        }
    ],
    'technical': [
        {
            'id': 'T1',
            'text': 'Explain the difference between synchronous and asynchronous programming.',
            'type': 'conceptual',
            'difficulty': 'medium',
            'keywords': ['async', 'sync', 'programming', 'concurrency'],
            'weight': 0.25
        },
        {
            'id': 'T2',
            'text': 'What is time complexity of binary search?',
            'type': 'technical',
            'difficulty': 'easy',
            'keywords': ['O(log n)', 'binary search', 'algorithm'],
            'weight': 0.25
        },
        {
            'id': 'T3',
            'text': 'Explain how REST APIs work.',
            'type': 'conceptual',
            'difficulty': 'medium',
            'keywords': ['REST', 'API', 'HTTP', 'endpoints'],
            'weight': 0.25
        },
        {
            'id': 'T4',
            'text': 'What are database indexes and why are they important?',
            'type': 'conceptual',
            'difficulty': 'medium',
            'keywords': ['database', 'index', 'performance', 'query'],
            'weight': 0.25
        }
    ],
    'scenario': [
        {
            'id': 'SC1',
            'text': 'A critical production bug occurs 30 minutes before launch. What steps would you take?',
            'type': 'problem-solving',
            'scenario_type': 'emergency',
            'keywords': ['troubleshooting', 'prioritization', 'communication'],
            'weight': 0.4
        },
        {
            'id': 'SC2',
            'text': 'How would you handle a situation where you disagree with your team lead on a technical approach?',
            'type': 'behavioral',
            'scenario_type': 'conflict',
            'keywords': ['communication', 'teamwork', 'conflict resolution'],
            'weight': 0.3
        },
        {
            'id': 'SC3',
            'text': 'Describe your approach to learning a new technology quickly.',
            'type': 'behavioral',
            'scenario_type': 'learning',
            'keywords': ['learning', 'adaptability', 'self-improvement'],
            'weight': 0.3
        }
    ]
}

# Admin configuration
admin_config = {
    'thresholds': {
        'screening': 0.6,
        'technical': 0.65,
        'scenario': 0.7
    },
    'benchmark_profiles': [
        {'name': 'Excellent', 'scores': [0.9, 0.85, 0.88]},
        {'name': 'Good', 'scores': [0.75, 0.8, 0.78]},
        {'name': 'Average', 'scores': [0.6, 0.65, 0.7]},
        {'name': 'Below Average', 'scores': [0.4, 0.5, 0.45]}
    ],
    'system_settings': {
        'interview_time_limit': 3600,
        'max_questions_per_round': 5,
        'auto_evaluation': True,
        'enable_knn': True,
        'enable_branching': True
    }
}

# Initialize benchmark profiles
benchmark_profiles = np.array([profile['scores'] for profile in admin_config['benchmark_profiles']])

# Initialize KNN model
knn_model = NearestNeighbors(n_neighbors=2, metric='euclidean')
knn_model.fit(benchmark_profiles)

class Candidate:
    def __init__(self, candidate_id, email, name):
        self.id = candidate_id
        self.email = email
        self.name = name
        self.current_round = 'screening'
        self.scores = {
            'screening': {'score': 0, 'answers': [], 'status': 'pending'},
            'technical': {'score': 0, 'answers': [], 'status': 'pending'},
            'scenario': {'score': 0, 'answers': [], 'status': 'pending'}
        }
        self.status = 'in_progress'  # in_progress, selected, waitlisted, rejected
        self.final_decision = None
        self.decision_explanation = None
        self.strengths = []
        self.improvement_areas = []
        self.created_at = datetime.datetime.now()
        self.last_activity = datetime.datetime.now()

class Admin:
    def __init__(self, admin_id, email, name):
        self.id = admin_id
        self.email = email
        self.name = name
        self.role = 'admin'  # admin, super_admin
        self.permissions = ['manage_questions', 'view_candidates', 'manage_interviews', 'configure_system']
        self.created_at = datetime.datetime.now()
        self.is_active = True

# Custom decorator for admin role check
def admin_required(f):
    @wraps(f)
    @jwt_required()
    def decorated_function(*args, **kwargs):
        claims = get_jwt()
        if claims.get('role') != 'admin':
            return jsonify({'error': 'Admin access required'}), 403
        return f(*args, **kwargs)
    return decorated_function

# Helper functions
def calculate_score(answer, question, round_type):
    """Calculate score based on answer quality and question type"""
    base_score = 0
    
    if round_type == 'screening':
        if question['type'] == 'yes-no':
            if 'yes' in answer.lower():
                base_score = 1.0
            else:
                base_score = 0.3
        else:
            # Simple keyword matching for screening
            answer_lower = answer.lower()
            keywords = question.get('keywords', [])
            matches = sum(1 for keyword in keywords if keyword in answer_lower)
            if matches > 0:
                base_score = min(0.3 + (matches * 0.2), 1.0)
            else:
                base_score = 0.2
    
    elif round_type == 'technical':
        # More sophisticated scoring for technical questions
        answer_length = len(answer.split())
        if answer_length < 10:
            base_score = 0.2
        elif answer_length < 30:
            base_score = 0.5
        else:
            base_score = 0.8
            
        # Check for technical keywords
        keywords = question.get('keywords', [])
        answer_lower = answer.lower()
        keyword_matches = sum(1 for keyword in keywords if keyword in answer_lower)
        if keyword_matches > 0:
            base_score = min(base_score + (keyword_matches * 0.1), 1.0)
    
    elif round_type == 'scenario':
        # Scenario-based scoring
        answer_length = len(answer.split())
        if answer_length < 20:
            base_score = 0.3
        elif answer_length < 50:
            base_score = 0.6
        else:
            base_score = 0.9
            
        # Check for problem-solving approach
        problem_keywords = ['analyze', 'identify', 'solve', 'approach', 'steps', 'communicate']
        matches = sum(1 for keyword in problem_keywords if keyword in answer.lower())
        if matches > 1:
            base_score = min(base_score + 0.1, 1.0)
    
    # Apply question weight
    weighted_score = base_score * question.get('weight', 1.0)
    return min(weighted_score, 1.0)

def evaluate_round(round_scores, round_type):
    """Evaluate if candidate passes the round"""
    total_score = sum(score for score in round_scores)
    avg_score = total_score / len(round_scores) if round_scores else 0
    
    threshold = admin_config['thresholds'].get(round_type, 0.65)
    return avg_score >= threshold, avg_score

def knn_similarity_evaluation(scores):
    """Use KNN to compare with benchmark profiles"""
    candidate_vector = np.array([scores.get('screening', 0), 
                                 scores.get('technical', 0), 
                                 scores.get('scenario', 0)])
    candidate_vector = candidate_vector.reshape(1, -1)
    
    distances, indices = knn_model.kneighbors(candidate_vector)
    similarity_score = 1 / (1 + distances[0][0])  # Convert distance to similarity
    
    nearest_profile = benchmark_profiles[indices[0][0]]
    profile_type = admin_config['benchmark_profiles'][indices[0][0]]['name']
    
    return {
        'similarity_score': float(similarity_score),
        'nearest_profile': nearest_profile.tolist(),
        'profile_type': profile_type,
        'distance': float(distances[0][0])
    }

def make_final_decision(candidate):
    """Make final decision based on all rounds"""
    scores = {
        'screening': candidate.scores['screening']['score'],
        'technical': candidate.scores['technical']['score'],
        'scenario': candidate.scores['scenario']['score']
    }
    
    # Check if any round was failed
    round_statuses = []
    for round_name in ['screening', 'technical', 'scenario']:
        round_data = candidate.scores[round_name]
        round_statuses.append(round_data.get('status') == 'passed')
    
    # All rounds must be passed
    if not all(round_statuses):
        candidate.status = 'rejected'
        candidate.final_decision = 'Rejected'
        candidate.decision_explanation = "Did not pass all interview rounds"
        return
    
    # Calculate overall score
    overall_score = sum(scores.values()) / 3
    
    # KNN evaluation
    knn_result = knn_similarity_evaluation(scores)
    
    # Decision logic
    if overall_score >= 0.8:
        candidate.status = 'selected'
        candidate.final_decision = 'Selected'
        candidate.decision_explanation = f"Excellent performance across all rounds. Overall score: {overall_score:.2f}"
        candidate.strengths = ['Strong technical skills', 'Good problem-solving', 'Clear communication']
    elif overall_score >= 0.7:
        candidate.status = 'selected'
        candidate.final_decision = 'Selected'
        candidate.decision_explanation = f"Good performance across all rounds. Overall score: {overall_score:.2f}"
        candidate.strengths = ['Solid technical foundation', 'Reasonable problem-solving approach']
        candidate.improvement_areas = ['Could improve on scenario responses']
    elif overall_score >= 0.65:
        candidate.status = 'waitlisted'
        candidate.final_decision = 'Waitlisted'
        candidate.decision_explanation = f"Average performance. Overall score: {overall_score:.2f}"
        candidate.strengths = ['Basic qualifications met']
        candidate.improvement_areas = ['Technical depth needs improvement', 'Scenario responses could be more detailed']
    else:
        candidate.status = 'rejected'
        candidate.final_decision = 'Rejected'
        candidate.decision_explanation = f"Below average performance. Overall score: {overall_score:.2f}"
        candidate.improvement_areas = ['Needs improvement in technical knowledge', 'Problem-solving approach needs work']
    
    # Add KNN insights
    candidate.decision_explanation += f" | Similarity to {knn_result['profile_type']} profile: {knn_result['similarity_score']:.2f}"

# Create default admin on startup
def create_default_admin():
    """Create a default admin if none exists"""
    default_email = "admin@test.com"
    if default_email not in admins_db:
        print("Creating default admin account...")
        hashed_password = bcrypt.generate_password_hash("admin123").decode('utf-8')
        admin_id = "ADM001"
        admin = Admin(admin_id, default_email, "Default Admin")
        admins_db[default_email] = {
            'id': admin_id,
            'email': default_email,
            'name': 'Default Admin',
            'password': hashed_password,
            'admin_object': admin
        }
        print(f"Default admin created: {default_email} / admin123")

# ===================== ADMIN ROUTES =====================

@app.route('/api/admin/register', methods=['POST'])
def admin_register():
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No data provided'}), 400
        
        print(f"Registration attempt data: {data}")
        
        email = data.get('email', '').strip()
        name = data.get('name', '').strip()
        password = data.get('password', '')
        secret_key = data.get('secret_key', '')
        
        if not email or not name or not password or not secret_key:
            return jsonify({'error': 'All fields are required'}), 400
        
        # Check for existing admin
        if email in admins_db:
            return jsonify({'error': 'Admin with this email already exists'}), 400
        
        # Verify secret key
        if secret_key != 'ADMIN_SECRET_123':
            return jsonify({'error': 'Invalid secret key'}), 401
        
        # Hash password
        hashed_password = bcrypt.generate_password_hash(password).decode('utf-8')
        admin_id = f"ADM{len(admins_db) + 1:03d}"
        
        # Create Admin object
        admin = Admin(admin_id, email, name)
        
        # Store in database
        admins_db[email] = {
            'id': admin_id,
            'email': email,
            'name': name,
            'password': hashed_password,
            'admin_object': admin
        }
        
        print(f"Admin registered successfully: {email} (ID: {admin_id})")
        print(f"Total admins in DB: {len(admins_db)}")
        
        return jsonify({
            'message': 'Admin registration successful',
            'admin_id': admin_id,
            'name': name,
            'email': email
        }), 201
        
    except Exception as e:
        print(f"Error in admin registration: {str(e)}")
        return jsonify({'error': 'Internal server error'}), 500

@app.route('/api/admin/login', methods=['POST'])
def admin_login():
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No data provided'}), 400
        
        print(f"Login attempt for email: {data.get('email')}")
        print(f"Total admins in DB: {len(admins_db)}")
        print(f"Admin emails in DB: {list(admins_db.keys())}")
        
        email = data.get('email', '').strip()
        password = data.get('password', '')
        
        if not email or not password:
            return jsonify({'error': 'Email and password are required'}), 400
        
        # Check if admin exists
        admin_data = admins_db.get(email)
        if not admin_data:
            print(f"Admin not found for email: {email}")
            return jsonify({'error': 'Invalid credentials'}), 401
        
        print(f"Admin found: {admin_data['email']}")
        
        # Verify password
        if not bcrypt.check_password_hash(admin_data['password'], password):
            print("Password incorrect")
            return jsonify({'error': 'Invalid credentials'}), 401
        
        # Create access token with admin role claim
        access_token = create_access_token(
            identity=admin_data['id'],
            additional_claims={'role': 'admin', 'email': email}
        )
        
        print(f"Login successful for admin: {email}")
        
        return jsonify({
            'access_token': access_token,
            'admin_id': admin_data['id'],
            'name': admin_data['name'],
            'email': email,
            'role': 'admin'
        }), 200
        
    except Exception as e:
        print(f"Error in admin login: {str(e)}")
        return jsonify({'error': 'Internal server error'}), 500

@app.route('/api/admin/check', methods=['GET'])
def check_admin_status():
    """Check if there are any admins in the system"""
    total_admins = len(admins_db)
    return jsonify({
        'total_admins': total_admins,
        'admin_emails': list(admins_db.keys()),
        'has_default_admin': 'admin@test.com' in admins_db
    }), 200

@app.route('/api/admin/create-default', methods=['POST'])
def create_default_admin_endpoint():
    """Endpoint to create default admin"""
    create_default_admin()
    return jsonify({
        'message': 'Default admin created',
        'email': 'admin@test.com',
        'password': 'admin123'
    }), 201

@app.route('/api/admin/dashboard', methods=['GET'])
@admin_required
def admin_dashboard():
    # Get statistics
    total_candidates = len(candidates_db)
    active_interviews = sum(1 for cand in interviews_db.values() if cand.status == 'in_progress')
    completed_interviews = sum(1 for cand in interviews_db.values() if cand.status in ['selected', 'rejected', 'waitlisted'])
    
    # Calculate selection rates
    selected = sum(1 for cand in interviews_db.values() if cand.status == 'selected')
    waitlisted = sum(1 for cand in interviews_db.values() if cand.status == 'waitlisted')
    rejected = sum(1 for cand in interviews_db.values() if cand.status == 'rejected')
    
    selection_rate = (selected / completed_interviews * 100) if completed_interviews > 0 else 0
    
    # Round-wise average scores
    round_scores = {'screening': [], 'technical': [], 'scenario': []}
    for candidate in interviews_db.values():
        for round_name in round_scores:
            if candidate.scores[round_name]['score'] > 0:
                round_scores[round_name].append(candidate.scores[round_name]['score'])
    
    avg_round_scores = {}
    for round_name, scores in round_scores.items():
        avg_round_scores[round_name] = sum(scores) / len(scores) if scores else 0
    
    return jsonify({
        'statistics': {
            'total_candidates': total_candidates,
            'active_interviews': active_interviews,
            'completed_interviews': completed_interviews,
            'selected_candidates': selected,
            'waitlisted_candidates': waitlisted,
            'rejected_candidates': rejected,
            'selection_rate': round(selection_rate, 2)
        },
        'average_scores': avg_round_scores,
        'system_status': {
            'total_questions': sum(len(q) for q in questions_db.values()),
            'total_admins': len(admins_db),
            'knn_enabled': admin_config['system_settings']['enable_knn']
        }
    }), 200

@app.route('/api/admin/candidates', methods=['GET'])
@admin_required
def get_all_candidates():
    candidates_list = []
    for email, data in candidates_db.items():
        candidate = interviews_db.get(data['id'])
        if candidate:
            candidates_list.append({
                'id': candidate.id,
                'name': candidate.name,
                'email': candidate.email,
                'current_round': candidate.current_round,
                'status': candidate.status,
                'final_decision': candidate.final_decision,
                'scores': {r: candidate.scores[r]['score'] for r in candidate.scores},
                'created_at': candidate.created_at.isoformat(),
                'last_activity': candidate.last_activity.isoformat()
            })
    
    return jsonify({
        'candidates': candidates_list,
        'total': len(candidates_list)
    }), 200

@app.route('/api/admin/candidates/<candidate_id>', methods=['GET'])
@admin_required
def get_candidate_details(candidate_id):
    candidate = interviews_db.get(candidate_id)
    if not candidate:
        return jsonify({'error': 'Candidate not found'}), 404
    
    # Get interview history
    history = []
    for round_name, data in candidate.scores.items():
        for answer in data['answers']:
            history.append({
                'round': round_name,
                'question': answer['question_text'],
                'answer': answer['answer'],
                'score': answer['score'],
                'timestamp': answer['timestamp']
            })
    
    return jsonify({
        'candidate': {
            'id': candidate.id,
            'name': candidate.name,
            'email': candidate.email,
            'current_round': candidate.current_round,
            'status': candidate.status,
            'final_decision': candidate.final_decision,
            'decision_explanation': candidate.decision_explanation,
            'strengths': candidate.strengths,
            'improvement_areas': candidate.improvement_areas,
            'created_at': candidate.created_at.isoformat(),
            'last_activity': candidate.last_activity.isoformat()
        },
        'scores': {
            round_name: {
                'score': candidate.scores[round_name]['score'],
                'status': candidate.scores[round_name]['status'],
                'total_answers': len(candidate.scores[round_name]['answers'])
            }
            for round_name in candidate.scores
        },
        'history': history
    }), 200

@app.route('/api/admin/questions', methods=['GET'])
@admin_required
def get_all_questions():
    return jsonify({
        'questions': questions_db,
        'rounds': list(questions_db.keys()),
        'total_by_round': {round: len(questions) for round, questions in questions_db.items()}
    }), 200

@app.route('/api/admin/questions/<round_name>', methods=['GET'])
@admin_required
def get_round_questions(round_name):
    if round_name not in questions_db:
        return jsonify({'error': 'Invalid round name'}), 400
    
    return jsonify({
        'round': round_name,
        'questions': questions_db[round_name],
        'total': len(questions_db[round_name])
    }), 200

@app.route('/api/admin/questions', methods=['POST'])
@admin_required
def add_question():
    data = request.json
    round_name = data.get('round')
    question_data = data.get('question')
    
    if not round_name or not question_data:
        return jsonify({'error': 'Round name and question data are required'}), 400
    
    if round_name not in questions_db:
        questions_db[round_name] = []
    
    # Generate question ID
    prefix = 'S' if round_name == 'screening' else 'T' if round_name == 'technical' else 'SC'
    existing_ids = [q['id'] for q in questions_db[round_name] if q['id'].startswith(prefix)]
    if existing_ids:
        last_num = max(int(q['id'][len(prefix):]) for q in questions_db[round_name] if q['id'].startswith(prefix))
        new_id = f"{prefix}{last_num + 1}"
    else:
        new_id = f"{prefix}1"
    
    question_data['id'] = new_id
    questions_db[round_name].append(question_data)
    
    return jsonify({
        'message': 'Question added successfully',
        'question_id': new_id,
        'round': round_name
    }), 201

@app.route('/api/admin/questions/<round_name>/<question_id>', methods=['PUT'])
@admin_required
def update_question(round_name, question_id):
    if round_name not in questions_db:
        return jsonify({'error': 'Invalid round name'}), 400
    
    question_data = request.json
    
    # Find and update question
    for i, question in enumerate(questions_db[round_name]):
        if question['id'] == question_id:
            # Preserve ID
            question_data['id'] = question_id
            questions_db[round_name][i] = question_data
            return jsonify({
                'message': 'Question updated successfully',
                'question_id': question_id
            }), 200
    
    return jsonify({'error': 'Question not found'}), 404

@app.route('/api/admin/questions/<round_name>/<question_id>', methods=['DELETE'])
@admin_required
def delete_question(round_name, question_id):
    if round_name not in questions_db:
        return jsonify({'error': 'Invalid round name'}), 400
    
    # Find and remove question
    for i, question in enumerate(questions_db[round_name]):
        if question['id'] == question_id:
            deleted_question = questions_db[round_name].pop(i)
            return jsonify({
                'message': 'Question deleted successfully',
                'deleted_question': deleted_question
            }), 200
    
    return jsonify({'error': 'Question not found'}), 404

@app.route('/api/admin/config/thresholds', methods=['GET'])
@admin_required
def get_thresholds():
    return jsonify({
        'thresholds': admin_config['thresholds'],
        'rounds': list(admin_config['thresholds'].keys())
    }), 200

@app.route('/api/admin/config/thresholds', methods=['PUT'])
@admin_required
def update_thresholds():
    data = request.json
    new_thresholds = data.get('thresholds')
    
    if not new_thresholds:
        return jsonify({'error': 'Thresholds data is required'}), 400
    
    # Validate thresholds
    for round_name, threshold in new_thresholds.items():
        if not isinstance(threshold, (int, float)) or threshold < 0 or threshold > 1:
            return jsonify({'error': f'Invalid threshold for {round_name}'}), 400
    
    admin_config['thresholds'] = new_thresholds
    return jsonify({
        'message': 'Thresholds updated successfully',
        'thresholds': admin_config['thresholds']
    }), 200

@app.route('/api/admin/config/benchmarks', methods=['GET'])
@admin_required
def get_benchmarks():
    return jsonify({
        'benchmarks': admin_config['benchmark_profiles'],
        'total_profiles': len(admin_config['benchmark_profiles'])
    }), 200

@app.route('/api/admin/config/benchmarks', methods=['POST'])
@admin_required
def add_benchmark():
    data = request.json
    profile_name = data.get('name')
    scores = data.get('scores')
    
    if not profile_name or not scores:
        return jsonify({'error': 'Name and scores are required'}), 400
    
    if len(scores) != 3:
        return jsonify({'error': 'Exactly 3 scores are required'}), 400
    
    # Validate scores
    for score in scores:
        if not isinstance(score, (int, float)) or score < 0 or score > 1:
            return jsonify({'error': 'Scores must be between 0 and 1'}), 400
    
    admin_config['benchmark_profiles'].append({
        'name': profile_name,
        'scores': scores
    })
    
    # Rebuild KNN model
    global benchmark_profiles, knn_model
    benchmark_profiles = np.array([profile['scores'] for profile in admin_config['benchmark_profiles']])
    knn_model = NearestNeighbors(n_neighbors=2, metric='euclidean')
    knn_model.fit(benchmark_profiles)
    
    return jsonify({
        'message': 'Benchmark profile added successfully',
        'total_profiles': len(admin_config['benchmark_profiles'])
    }), 201

@app.route('/api/admin/config/benchmarks/<int:index>', methods=['DELETE'])
@admin_required
def delete_benchmark(index):
    if index < 0 or index >= len(admin_config['benchmark_profiles']):
        return jsonify({'error': 'Invalid benchmark index'}), 400
    
    if len(admin_config['benchmark_profiles']) <= 2:
        return jsonify({'error': 'At least 2 benchmark profiles are required'}), 400
    
    deleted_profile = admin_config['benchmark_profiles'].pop(index)
    
    # Rebuild KNN model
    global benchmark_profiles, knn_model
    benchmark_profiles = np.array([profile['scores'] for profile in admin_config['benchmark_profiles']])
    knn_model = NearestNeighbors(n_neighbors=2, metric='euclidean')
    knn_model.fit(benchmark_profiles)
    
    return jsonify({
        'message': 'Benchmark profile deleted successfully',
        'deleted_profile': deleted_profile
    }), 200

@app.route('/api/admin/config/settings', methods=['GET'])
@admin_required
def get_settings():
    return jsonify({
        'settings': admin_config['system_settings']
    }), 200

@app.route('/api/admin/config/settings', methods=['PUT'])
@admin_required
def update_settings():
    data = request.json
    new_settings = data.get('settings')
    
    if not new_settings:
        return jsonify({'error': 'Settings data is required'}), 400
    
    admin_config['system_settings'].update(new_settings)
    return jsonify({
        'message': 'Settings updated successfully',
        'settings': admin_config['system_settings']
    }), 200

@app.route('/api/admin/analytics/performance', methods=['GET'])
@admin_required
def get_performance_analytics():
    # Calculate various analytics
    candidates_data = []
    for candidate in interviews_db.values():
        scores = [candidate.scores[round]['score'] for round in ['screening', 'technical', 'scenario']]
        overall = sum(scores) / 3 if scores else 0
        
        candidates_data.append({
            'id': candidate.id,
            'name': candidate.name,
            'scores': scores,
            'overall_score': overall,
            'status': candidate.status,
            'final_decision': candidate.final_decision
        })
    
    # Calculate statistics
    if candidates_data:
        overall_scores = [c['overall_score'] for c in candidates_data]
        avg_overall = sum(overall_scores) / len(overall_scores)
        min_overall = min(overall_scores)
        max_overall = max(overall_scores)
    else:
        avg_overall = min_overall = max_overall = 0
    
    # Round-wise statistics
    round_stats = {}
    for round_name in ['screening', 'technical', 'scenario']:
        scores = [candidate.scores[round_name]['score'] for candidate in interviews_db.values() 
                 if candidate.scores[round_name]['score'] > 0]
        if scores:
            round_stats[round_name] = {
                'average': sum(scores) / len(scores),
                'min': min(scores),
                'max': max(scores),
                'count': len(scores)
            }
    
    return jsonify({
        'summary': {
            'total_candidates': len(candidates_data),
            'average_overall_score': avg_overall,
            'min_overall_score': min_overall,
            'max_overall_score': max_overall
        },
        'round_statistics': round_stats,
        'decision_distribution': {
            'selected': sum(1 for c in candidates_data if c['status'] == 'selected'),
            'waitlisted': sum(1 for c in candidates_data if c['status'] == 'waitlisted'),
            'rejected': sum(1 for c in candidates_data if c['status'] == 'rejected'),
            'in_progress': sum(1 for c in candidates_data if c['status'] == 'in_progress')
        }
    }), 200

@app.route('/api/admin/candidates/<candidate_id>/reset', methods=['POST'])
@admin_required
def admin_reset_candidate(candidate_id):
    candidate = interviews_db.get(candidate_id)
    if not candidate:
        return jsonify({'error': 'Candidate not found'}), 404
    
    # Reset candidate interview
    candidate.current_round = 'screening'
    candidate.status = 'in_progress'
    candidate.final_decision = None
    candidate.decision_explanation = None
    candidate.strengths = []
    candidate.improvement_areas = []
    
    for round_name in candidate.scores:
        candidate.scores[round_name] = {'score': 0, 'answers': [], 'status': 'pending'}
    
    return jsonify({
        'message': 'Candidate interview reset successfully',
        'candidate_id': candidate_id
    }), 200

# ===================== EXISTING CANDIDATE ROUTES (UNCHANGED) =====================

@app.route('/api/register', methods=['POST'])
def register():
    data = request.json
    email = data.get('email')
    name = data.get('name')
    password = data.get('password')
    
    if email in candidates_db:
        return jsonify({'error': 'Candidate already exists'}), 400
    
    hashed_password = bcrypt.generate_password_hash(password).decode('utf-8')
    candidate_id = f"CAND{len(candidates_db) + 1:03d}"
    
    candidate = Candidate(candidate_id, email, name)
    candidates_db[email] = {
        'id': candidate_id,
        'email': email,
        'name': name,
        'password': hashed_password,
        'candidate_object': candidate
    }
    
    interviews_db[candidate_id] = candidate
    
    return jsonify({
        'message': 'Registration successful',
        'candidate_id': candidate_id
    }), 201

@app.route('/api/login', methods=['POST'])
def login():
    data = request.json
    email = data.get('email')
    password = data.get('password')
    
    candidate_data = candidates_db.get(email)
    if not candidate_data or not bcrypt.check_password_hash(candidate_data['password'], password):
        return jsonify({'error': 'Invalid credentials'}), 401
    
    access_token = create_access_token(identity=candidate_data['id'])
    return jsonify({
        'access_token': access_token,
        'candidate_id': candidate_data['id'],
        'name': candidate_data['name'],
        'email': email
    }), 200

@app.route('/api/start-interview', methods=['POST'])
@jwt_required()
def start_interview():
    candidate_id = get_jwt_identity()
    candidate = interviews_db.get(candidate_id)
    
    if not candidate:
        return jsonify({'error': 'Candidate not found'}), 404
    
    # Update last activity
    candidate.last_activity = datetime.datetime.now()
    
    # Reset if needed
    if candidate.status == 'rejected' or candidate.status == 'selected':
        candidate.current_round = 'screening'
        candidate.status = 'in_progress'
        for round_name in candidate.scores:
            candidate.scores[round_name] = {'score': 0, 'answers': [], 'status': 'pending'}
    
    # Get first question of current round
    round_questions = questions_db.get(candidate.current_round, [])
    if not round_questions:
        return jsonify({'error': 'No questions available'}), 404
    
    return jsonify({
        'candidate_id': candidate_id,
        'current_round': candidate.current_round,
        'question': round_questions[0],
        'question_number': 1,
        'total_questions': len(round_questions),
        'round_status': candidate.scores[candidate.current_round]['status']
    }), 200

@app.route('/api/submit-answer', methods=['POST'])
@jwt_required()
def submit_answer():
    candidate_id = get_jwt_identity()
    candidate = interviews_db.get(candidate_id)
    
    if not candidate:
        return jsonify({'error': 'Candidate not found'}), 404
    
    # Update last activity
    candidate.last_activity = datetime.datetime.now()
    
    data = request.json
    answer = data.get('answer', '')
    question_id = data.get('question_id')
    
    current_round = candidate.current_round
    round_questions = questions_db.get(current_round, [])
    
    # Find the question
    question = None
    for q in round_questions:
        if q['id'] == question_id:
            question = q
            break
    
    if not question:
        return jsonify({'error': 'Question not found'}), 404
    
    # Calculate score
    score = calculate_score(answer, question, current_round)
    
    # Store answer and score
    candidate.scores[current_round]['answers'].append({
        'question_id': question_id,
        'question_text': question['text'],
        'answer': answer,
        'score': score,
        'timestamp': datetime.datetime.now().isoformat()
    })
    
    # Get next question or evaluate round
    current_answers = candidate.scores[current_round]['answers']
    current_question_index = len(current_answers) - 1
    
    if current_question_index + 1 < len(round_questions):
        # More questions in this round
        next_question = round_questions[current_question_index + 1]
        
        # Branching logic: adjust difficulty based on performance
        if score < 0.4 and 'difficulty' in next_question:
            # For weak performance, simplify next question if possible
            if next_question['difficulty'] == 'hard':
                # Skip to next medium question
                for i in range(current_question_index + 1, len(round_questions)):
                    if round_questions[i].get('difficulty') == 'medium':
                        next_question = round_questions[i]
                        break
        
        return jsonify({
            'status': 'continue',
            'score': score,
            'next_question': next_question,
            'question_number': current_question_index + 2,
            'total_questions': len(round_questions),
            'feedback': f"Answer received. Score: {score:.2f}"
        }), 200
    else:
        # End of round - evaluate
        round_scores = [ans['score'] for ans in current_answers]
        passed, avg_score = evaluate_round(round_scores, current_round)
        
        candidate.scores[current_round]['score'] = avg_score
        candidate.scores[current_round]['status'] = 'passed' if passed else 'failed'
        
        if not passed:
            # Candidate failed this round
            candidate.status = 'rejected'
            candidate.final_decision = 'Rejected'
            candidate.decision_explanation = f"Did not pass {current_round} round. Score: {avg_score:.2f}"
            
            return jsonify({
                'status': 'round_failed',
                'round': current_round,
                'average_score': avg_score,
                'passed': False,
                'threshold': 0.65,
                'final_decision': candidate.final_decision,
                'explanation': candidate.decision_explanation
            }), 200
        
        # Move to next round or make final decision
        round_order = ['screening', 'technical', 'scenario']
        current_index = round_order.index(current_round)
        
        if current_index + 1 < len(round_order):
            next_round = round_order[current_index + 1]
            candidate.current_round = next_round
            
            # Get first question of next round
            next_round_questions = questions_db.get(next_round, [])
            
            return jsonify({
                'status': 'round_passed',
                'round': current_round,
                'average_score': avg_score,
                'passed': True,
                'next_round': next_round,
                'next_question': next_round_questions[0] if next_round_questions else None,
                'question_number': 1,
                'total_questions': len(next_round_questions)
            }), 200
        else:
            # All rounds completed - make final decision
            make_final_decision(candidate)
            
            return jsonify({
                'status': 'interview_complete',
                'final_decision': candidate.final_decision,
                'status': candidate.status,
                'explanation': candidate.decision_explanation,
                'strengths': candidate.strengths,
                'improvement_areas': candidate.improvement_areas,
                'scores': {
                    'screening': candidate.scores['screening']['score'],
                    'technical': candidate.scores['technical']['score'],
                    'scenario': candidate.scores['scenario']['score']
                },
                'overall_score': sum([
                    candidate.scores['screening']['score'],
                    candidate.scores['technical']['score'],
                    candidate.scores['scenario']['score']
                ]) / 3
            }), 200

@app.route('/api/candidate-status', methods=['GET'])
@jwt_required()
def get_candidate_status():
    candidate_id = get_jwt_identity()
    candidate = interviews_db.get(candidate_id)
    
    if not candidate:
        return jsonify({'error': 'Candidate not found'}), 404
    
    return jsonify({
        'candidate_id': candidate.id,
        'name': candidate.name,
        'email': candidate.email,
        'current_round': candidate.current_round,
        'status': candidate.status,
        'final_decision': candidate.final_decision,
        'scores': {
            round_name: data['score']
            for round_name, data in candidate.scores.items()
        },
        'round_statuses': {
            round_name: data['status']
            for round_name, data in candidate.scores.items()
        }
    }), 200

@app.route('/api/interview-history', methods=['GET'])
@jwt_required()
def get_interview_history():
    candidate_id = get_jwt_identity()
    candidate = interviews_db.get(candidate_id)
    
    if not candidate:
        return jsonify({'error': 'Candidate not found'}), 404
    
    history = []
    for round_name, data in candidate.scores.items():
        for answer in data['answers']:
            history.append({
                'round': round_name,
                'question': answer['question_text'],
                'answer': answer['answer'],
                'score': answer['score'],
                'timestamp': answer['timestamp']
            })
    
    return jsonify({
        'history': history,
        'total_answers': len(history)
    }), 200

@app.route('/api/reset-interview', methods=['POST'])
@jwt_required()
def reset_interview():
    candidate_id = get_jwt_identity()
    candidate = interviews_db.get(candidate_id)
    
    if not candidate:
        return jsonify({'error': 'Candidate not found'}), 404
    
    # Reset interview
    candidate.current_round = 'screening'
    candidate.status = 'in_progress'
    candidate.final_decision = None
    candidate.decision_explanation = None
    candidate.strengths = []
    candidate.improvement_areas = []
    
    for round_name in candidate.scores:
        candidate.scores[round_name] = {'score': 0, 'answers': [], 'status': 'pending'}
    
    return jsonify({
        'message': 'Interview reset successfully',
        'current_round': candidate.current_round
    }), 200

@app.route('/api/health', methods=['GET'])
def health_check():
    return jsonify({
        'status': 'healthy', 
        'message': 'AI Interview System is running',
        'total_candidates': len(candidates_db),
        'total_admins': len(admins_db),
        'total_interviews': len(interviews_db)
    }), 200

if __name__ == '__main__':
    # Create default admin on startup
    create_default_admin()
    print("=" * 50)
    print("AI Interview System Backend")
    print("=" * 50)
    print(f"Default Admin Credentials:")
    print(f"Email: admin@test.com")
    print(f"Password: admin123")
    print(f"Secret Key for Registration: ADMIN_SECRET_123")
    print("=" * 50)
    print(f"Total Admins: {len(admins_db)}")
    print(f"Admin Emails: {list(admins_db.keys())}")
    print("=" * 50)
    print("Server starting on http://localhost:5000")
    print("Candidate App: http://localhost:5173")
    print("Admin Panel: http://localhost:5174")
    print("=" * 50)
    app.run(debug=True, port=5000)