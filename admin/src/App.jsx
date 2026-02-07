import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './App.css';

// Configure axios
const API_BASE_URL = 'http://localhost:5000/api';
axios.interceptors.request.use(config => {
  const token = localStorage.getItem('admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const App = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [adminData, setAdminData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [activeTab, setActiveTab] = useState('dashboard');

  // Auth state
  const [loginData, setLoginData] = useState({
    email: '',
    password: ''
  });
  
  const [registerData, setRegisterData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    secretKey: 'ADMIN_SECRET_123' // Default value to help users
  });

  // Dashboard data
  const [dashboardStats, setDashboardStats] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [questions, setQuestions] = useState({});
  const [thresholds, setThresholds] = useState({});
  const [benchmarks, setBenchmarks] = useState([]);
  const [settings, setSettings] = useState({});
  const [analytics, setAnalytics] = useState(null);

  // Form states
  const [newQuestion, setNewQuestion] = useState({
    round: 'screening',
    text: '',
    type: 'open-ended',
    keywords: '',
    weight: 0.3,
    difficulty: 'medium'
  });

  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [selectedRound, setSelectedRound] = useState('screening');

  useEffect(() => {
    const token = localStorage.getItem('admin_token');
    if (token) {
      checkAuthStatus();
    }
  }, []);

  const checkAuthStatus = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/dashboard`);
      setAdminData({
        id: response.data.admin_id,
        name: response.data.name
      });
      setIsAuthenticated(true);
      loadDashboardData();
    } catch (error) {
      console.error('Admin auth check failed:', error);
      localStorage.removeItem('admin_token');
    }
  };

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    
    try {
      const response = await axios.post(`${API_BASE_URL}/admin/login`, {
        email: loginData.email,
        password: loginData.password
      });
      
      localStorage.setItem('admin_token', response.data.access_token);
      setAdminData({
        id: response.data.admin_id,
        name: response.data.name
      });
      setIsAuthenticated(true);
      setMessage('Login successful!');
      loadDashboardData();
    } catch (error) {
      console.error('Login error:', error);
      if (error.response?.data?.error) {
        setMessage(error.response.data.error);
      } else if (error.response?.status === 401) {
        setMessage('Invalid email or password');
      } else if (error.response?.status === 400) {
        setMessage('Please fill in all fields');
      } else {
        setMessage('Login failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAdminRegister = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    
    // Validation
    if (!registerData.name || !registerData.email || !registerData.password || !registerData.confirmPassword || !registerData.secretKey) {
      setMessage('All fields are required');
      setLoading(false);
      return;
    }
    
    if (registerData.password !== registerData.confirmPassword) {
      setMessage('Passwords do not match');
      setLoading(false);
      return;
    }
    
    if (registerData.secretKey !== 'ADMIN_SECRET_123') {
      setMessage('Invalid secret key. Use: ADMIN_SECRET_123');
      setLoading(false);
      return;
    }
    
    try {
      // Send data with correct field names (secret_key instead of secretKey)
      const response = await axios.post(`${API_BASE_URL}/admin/register`, {
        name: registerData.name,
        email: registerData.email,
        password: registerData.password,
        secret_key: registerData.secretKey // Correct field name
      });
      
      setMessage('Registration successful! Please login.');
      setIsRegistering(false);
      setLoginData({
        email: registerData.email,
        password: ''
      });
    } catch (error) {
      console.error('Registration error:', error);
      if (error.response?.data?.error) {
        setMessage(error.response.data.error);
      } else if (error.response?.status === 400) {
        setMessage('Invalid data or admin already exists');
      } else if (error.response?.status === 401) {
        setMessage('Invalid secret key');
      } else {
        setMessage('Registration failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const loadDashboardData = async () => {
    try {
      const [dashboardRes, candidatesRes, questionsRes, thresholdsRes, benchmarksRes, settingsRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/admin/dashboard`),
        axios.get(`${API_BASE_URL}/admin/candidates`),
        axios.get(`${API_BASE_URL}/admin/questions`),
        axios.get(`${API_BASE_URL}/admin/config/thresholds`),
        axios.get(`${API_BASE_URL}/admin/config/benchmarks`),
        axios.get(`${API_BASE_URL}/admin/config/settings`)
      ]);
      
      setDashboardStats(dashboardRes.data);
      setCandidates(candidatesRes.data.candidates);
      setQuestions(questionsRes.data.questions);
      setThresholds(thresholdsRes.data.thresholds);
      setBenchmarks(benchmarksRes.data.benchmarks);
      setSettings(settingsRes.data.settings);
      setActiveTab('dashboard');
    } catch (error) {
      console.error('Failed to load dashboard data:', error);
      if (error.response?.status === 401 || error.response?.status === 403) {
        setMessage('Session expired. Please login again.');
        handleLogout();
      }
    }
  };

  const loadAnalytics = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/analytics/performance`);
      setAnalytics(response.data);
      setActiveTab('analytics');
    } catch (error) {
      console.error('Failed to load analytics:', error);
      setMessage('Failed to load analytics');
    }
  };

  const handleAddQuestion = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    
    try {
      const questionData = {
        round: newQuestion.round,
        question: {
          text: newQuestion.text,
          type: newQuestion.type,
          keywords: newQuestion.keywords.split(',').map(k => k.trim()).filter(k => k),
          weight: parseFloat(newQuestion.weight)
        }
      };
      
      if (newQuestion.round === 'technical' || newQuestion.round === 'scenario') {
        questionData.question.difficulty = newQuestion.difficulty;
      }
      
      if (newQuestion.round === 'scenario') {
        questionData.question.scenario_type = newQuestion.type === 'problem-solving' ? 'emergency' : 'behavioral';
      }
      
      const response = await axios.post(`${API_BASE_URL}/admin/questions`, questionData);
      
      setMessage(`Question added successfully! ID: ${response.data.question_id}`);
      setNewQuestion({
        round: 'screening',
        text: '',
        type: 'open-ended',
        keywords: '',
        weight: 0.3,
        difficulty: 'medium'
      });
      
      // Refresh questions
      const questionsRes = await axios.get(`${API_BASE_URL}/admin/questions`);
      setQuestions(questionsRes.data.questions);
    } catch (error) {
      console.error('Add question error:', error);
      setMessage(error.response?.data?.error || 'Failed to add question');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteQuestion = async (round, questionId) => {
    if (!window.confirm('Are you sure you want to delete this question?')) {
      return;
    }
    
    try {
      await axios.delete(`${API_BASE_URL}/admin/questions/${round}/${questionId}`);
      setMessage('Question deleted successfully');
      
      // Refresh questions
      const questionsRes = await axios.get(`${API_BASE_URL}/admin/questions`);
      setQuestions(questionsRes.data.questions);
    } catch (error) {
      console.error('Delete question error:', error);
      setMessage(error.response?.data?.error || 'Failed to delete question');
    }
  };

  const handleUpdateThresholds = async () => {
    try {
      await axios.put(`${API_BASE_URL}/admin/config/thresholds`, { thresholds });
      setMessage('Thresholds updated successfully');
    } catch (error) {
      console.error('Update thresholds error:', error);
      setMessage(error.response?.data?.error || 'Failed to update thresholds');
    }
  };

  const handleUpdateSettings = async () => {
    try {
      await axios.put(`${API_BASE_URL}/admin/config/settings`, { settings });
      setMessage('Settings updated successfully');
    } catch (error) {
      console.error('Update settings error:', error);
      setMessage(error.response?.data?.error || 'Failed to update settings');
    }
  };

  const handleAddBenchmark = async () => {
    const name = prompt('Enter benchmark profile name:');
    if (!name) return;
    
    const scores = prompt('Enter 3 scores (comma-separated, 0-1):\nExample: 0.8, 0.75, 0.85');
    if (!scores) return;
    
    const scoreArray = scores.split(',').map(s => parseFloat(s.trim()));
    
    if (scoreArray.length !== 3 || scoreArray.some(s => isNaN(s) || s < 0 || s > 1)) {
      setMessage('Invalid scores. Please enter 3 numbers between 0 and 1.');
      return;
    }
    
    try {
      await axios.post(`${API_BASE_URL}/admin/config/benchmarks`, {
        name,
        scores: scoreArray
      });
      
      setMessage('Benchmark profile added successfully');
      const benchmarksRes = await axios.get(`${API_BASE_URL}/admin/config/benchmarks`);
      setBenchmarks(benchmarksRes.data.benchmarks);
    } catch (error) {
      console.error('Add benchmark error:', error);
      setMessage(error.response?.data?.error || 'Failed to add benchmark');
    }
  };

  const handleDeleteBenchmark = async (index) => {
    if (!window.confirm('Are you sure you want to delete this benchmark profile?')) {
      return;
    }
    
    try {
      await axios.delete(`${API_BASE_URL}/admin/config/benchmarks/${index}`);
      setMessage('Benchmark profile deleted successfully');
      const benchmarksRes = await axios.get(`${API_BASE_URL}/admin/config/benchmarks`);
      setBenchmarks(benchmarksRes.data.benchmarks);
    } catch (error) {
      console.error('Delete benchmark error:', error);
      setMessage(error.response?.data?.error || 'Failed to delete benchmark');
    }
  };

  const handleViewCandidateDetails = async (candidateId) => {
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/candidates/${candidateId}`);
      setSelectedCandidate(response.data);
      setActiveTab('candidateDetails');
    } catch (error) {
      console.error('Failed to load candidate details:', error);
      setMessage('Failed to load candidate details');
    }
  };

  const handleResetCandidate = async (candidateId) => {
    if (!window.confirm('Are you sure you want to reset this candidate\'s interview?')) {
      return;
    }
    
    try {
      await axios.post(`${API_BASE_URL}/admin/candidates/${candidateId}/reset`);
      setMessage('Candidate interview reset successfully');
      loadDashboardData();
    } catch (error) {
      console.error('Reset candidate error:', error);
      setMessage(error.response?.data?.error || 'Failed to reset candidate');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('admin_token');
    setIsAuthenticated(false);
    setAdminData(null);
    setMessage('');
  };

  // Test backend connection
  const testBackendConnection = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/health`);
      console.log('Backend health:', response.data);
      return true;
    } catch (error) {
      console.error('Backend connection failed:', error);
      return false;
    }
  };

  // Test admin endpoints
  const testAdminEndpoints = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/check`);
      console.log('Admin check:', response.data);
      return response.data;
    } catch (error) {
      console.error('Admin check failed:', error);
      return null;
    }
  };

  // Check backend on component mount
  useEffect(() => {
    const checkBackend = async () => {
      const isBackendUp = await testBackendConnection();
      if (!isBackendUp) {
        setMessage('Backend server is not running. Please start the backend on port 5000.');
      } else {
        const adminStatus = await testAdminEndpoints();
        if (adminStatus) {
          console.log(`Total admins: ${adminStatus.total_admins}`);
          console.log(`Default admin exists: ${adminStatus.has_default_admin}`);
        }
      }
    };
    
    checkBackend();
  }, []);

  // Authentication Forms
  if (!isAuthenticated) {
    return (
      <div className="admin-auth-container">
        <div className="admin-auth-card">
          <h1 className="admin-auth-title">AI Interview System - Admin Panel</h1>
          
          <div className="admin-auth-tabs">
            <button 
              className={`admin-auth-tab ${!isRegistering ? 'active' : ''}`}
              onClick={() => setIsRegistering(false)}
              type="button"
            >
              Admin Login
            </button>
            <button 
              className={`admin-auth-tab ${isRegistering ? 'active' : ''}`}
              onClick={() => setIsRegistering(true)}
              type="button"
            >
              Register Admin
            </button>
          </div>
          
          {isRegistering ? (
            <form className="admin-auth-form" onSubmit={handleAdminRegister}>
              <div className="form-group">
                <label>Full Name *</label>
                <input
                  type="text"
                  placeholder="Admin Name"
                  value={registerData.name}
                  onChange={(e) => setRegisterData({...registerData, name: e.target.value})}
                  required
                />
              </div>
              
              <div className="form-group">
                <label>Email Address *</label>
                <input
                  type="email"
                  placeholder="admin@example.com"
                  value={registerData.email}
                  onChange={(e) => setRegisterData({...registerData, email: e.target.value})}
                  required
                />
              </div>
              
              <div className="form-group">
                <label>Password *</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={registerData.password}
                  onChange={(e) => setRegisterData({...registerData, password: e.target.value})}
                  required
                />
              </div>
              
              <div className="form-group">
                <label>Confirm Password *</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={registerData.confirmPassword}
                  onChange={(e) => setRegisterData({...registerData, confirmPassword: e.target.value})}
                  required
                />
              </div>
              
              <div className="form-group">
                <label>Secret Key *</label>
                <input
                  type="password"
                  placeholder="Enter admin secret key"
                  value={registerData.secretKey}
                  onChange={(e) => setRegisterData({...registerData, secretKey: e.target.value})}
                  required
                />
                <small className="form-hint">Use: ADMIN_SECRET_123</small>
              </div>
              
              <button type="submit" className="admin-auth-button" disabled={loading}>
                {loading ? 'Creating Admin Account...' : 'Register Admin'}
              </button>
              
              <div className="auth-note">
                <p><strong>Note:</strong> Already have an account? <button type="button" className="text-link" onClick={() => setIsRegistering(false)}>Login here</button></p>
                <p><strong>Default Admin:</strong> admin@test.com / admin123</p>
              </div>
            </form>
          ) : (
            <form className="admin-auth-form" onSubmit={handleAdminLogin}>
              <div className="form-group">
                <label>Email Address *</label>
                <input
                  type="email"
                  placeholder="admin@example.com"
                  value={loginData.email}
                  onChange={(e) => setLoginData({...loginData, email: e.target.value})}
                  required
                />
              </div>
              
              <div className="form-group">
                <label>Password *</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={loginData.password}
                  onChange={(e) => setLoginData({...loginData, password: e.target.value})}
                  required
                />
              </div>
              
              <button type="submit" className="admin-auth-button" disabled={loading}>
                {loading ? 'Logging in...' : 'Login as Admin'}
              </button>
              
              <div className="auth-note">
                <p><strong>Default Admin:</strong> admin@test.com / admin123</p>
                <p>Don't have an account? <button type="button" className="text-link" onClick={() => setIsRegistering(true)}>Register here</button></p>
              </div>
            </form>
          )}
          
          {message && (
            <div className={`admin-auth-message ${message.includes('success') ? 'success' : 'error'}`}>
              {message}
            </div>
          )}
          
          <div className="admin-auth-features">
            <h3>Admin Features:</h3>
            <ul>
              <li>• View and manage all candidates</li>
              <li>• Add/Edit/Delete interview questions</li>
              <li>• Configure scoring thresholds</li>
              <li>• Manage benchmark profiles</li>
              <li>• System configuration and settings</li>
              <li>• Performance analytics and reports</li>
              <li>• Reset candidate interviews</li>
            </ul>
          </div>
        </div>
      </div>
    );
  }

  // Admin Panel Main Content
  return (
    <div className="admin-container">
      {/* Header */}
      <header className="admin-header">
        <div className="admin-header-content">
          <div className="admin-header-logo">
            <h1>AI Interview System - Admin Panel</h1>
            <div className="admin-info">
              <span className="admin-name">Admin: {adminData?.name}</span>
              <span className="admin-id">ID: {adminData?.id}</span>
            </div>
          </div>
          
          <div className="admin-header-actions">
            <button 
              onClick={handleLogout} 
              className="admin-logout-button"
              type="button"
            >
              Logout
            </button>
          </div>
        </div>
        
        {/* Navigation Tabs */}
        <nav className="admin-nav">
          <button 
            className={`admin-nav-tab ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => { setActiveTab('dashboard'); loadDashboardData(); }}
            type="button"
          >
            <span className="tab-icon">📊</span>
            Dashboard
          </button>
          <button 
            className={`admin-nav-tab ${activeTab === 'candidates' ? 'active' : ''}`}
            onClick={() => setActiveTab('candidates')}
            type="button"
          >
            <span className="tab-icon">👥</span>
            Candidates
          </button>
          <button 
            className={`admin-nav-tab ${activeTab === 'questions' ? 'active' : ''}`}
            onClick={() => setActiveTab('questions')}
            type="button"
          >
            <span className="tab-icon">❓</span>
            Questions
          </button>
          <button 
            className={`admin-nav-tab ${activeTab === 'configuration' ? 'active' : ''}`}
            onClick={() => setActiveTab('configuration')}
            type="button"
          >
            <span className="tab-icon">⚙️</span>
            Configuration
          </button>
          <button 
            className={`admin-nav-tab ${activeTab === 'analytics' ? 'active' : ''}`}
            onClick={loadAnalytics}
            type="button"
          >
            <span className="tab-icon">📈</span>
            Analytics
          </button>
        </nav>
      </header>

      <main className="admin-main">
        {/* Message Display */}
        {message && (
          <div className="admin-message">
            {message}
            <button onClick={() => setMessage('')} className="message-close" type="button">×</button>
          </div>
        )}

        {/* Dashboard Tab */}
        {activeTab === 'dashboard' && dashboardStats && (
          <div className="admin-tab-content">
            <h2>Dashboard Overview</h2>
            
            {/* Statistics Cards */}
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon">👥</div>
                <div className="stat-content">
                  <div className="stat-value">{dashboardStats.statistics.total_candidates}</div>
                  <div className="stat-label">Total Candidates</div>
                </div>
              </div>
              
              <div className="stat-card">
                <div className="stat-icon">🎯</div>
                <div className="stat-content">
                  <div className="stat-value">{dashboardStats.statistics.active_interviews}</div>
                  <div className="stat-label">Active Interviews</div>
                </div>
              </div>
              
              <div className="stat-card">
                <div className="stat-icon">✅</div>
                <div className="stat-content">
                  <div className="stat-value">{dashboardStats.statistics.completed_interviews}</div>
                  <div className="stat-label">Completed Interviews</div>
                </div>
              </div>
              
              <div className="stat-card">
                <div className="stat-icon">🏆</div>
                <div className="stat-content">
                  <div className="stat-value">{dashboardStats.statistics.selection_rate}%</div>
                  <div className="stat-label">Selection Rate</div>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="quick-actions">
              <h3>Quick Actions</h3>
              <div className="action-buttons">
                <button 
                  onClick={() => setActiveTab('questions')}
                  className="action-button"
                  type="button"
                >
                  <span className="action-icon">➕</span>
                  Add New Question
                </button>
                <button 
                  onClick={loadAnalytics}
                  className="action-button"
                  type="button"
                >
                  <span className="action-icon">📈</span>
                  View Analytics
                </button>
                <button 
                  onClick={() => setActiveTab('configuration')}
                  className="action-button"
                  type="button"
                >
                  <span className="action-icon">⚙️</span>
                  System Settings
                </button>
              </div>
            </div>

            {/* Recent Candidates */}
            <div className="recent-candidates">
              <h3>Recent Candidates</h3>
              <div className="candidates-table-container">
                <table className="candidates-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Status</th>
                      <th>Current Round</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {candidates.slice(0, 5).map(candidate => (
                      <tr key={candidate.id}>
                        <td>{candidate.id}</td>
                        <td>{candidate.name}</td>
                        <td>{candidate.email}</td>
                        <td>
                          <span className={`status-badge ${candidate.status}`}>
                            {candidate.status}
                          </span>
                        </td>
                        <td>{candidate.current_round}</td>
                        <td>
                          <button 
                            onClick={() => handleViewCandidateDetails(candidate.id)}
                            className="table-button view"
                            type="button"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Candidates Tab */}
        {activeTab === 'candidates' && (
          <div className="admin-tab-content">
            <h2>Candidate Management</h2>
            
            <div className="candidates-table-container">
              <table className="candidates-table full">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Status</th>
                    <th>Current Round</th>
                    <th>Screening</th>
                    <th>Technical</th>
                    <th>Scenario</th>
                    <th>Created At</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map(candidate => (
                    <tr key={candidate.id}>
                      <td>{candidate.id}</td>
                      <td>{candidate.name}</td>
                      <td>{candidate.email}</td>
                      <td>
                        <span className={`status-badge ${candidate.status}`}>
                          {candidate.status}
                        </span>
                      </td>
                      <td>{candidate.current_round}</td>
                      <td>{candidate.scores?.screening?.toFixed(2) || '0.00'}</td>
                      <td>{candidate.scores?.technical?.toFixed(2) || '0.00'}</td>
                      <td>{candidate.scores?.scenario?.toFixed(2) || '0.00'}</td>
                      <td>{new Date(candidate.created_at).toLocaleDateString()}</td>
                      <td>
                        <div className="table-actions">
                          <button 
                            onClick={() => handleViewCandidateDetails(candidate.id)}
                            className="table-button view"
                            type="button"
                          >
                            View
                          </button>
                          <button 
                            onClick={() => handleResetCandidate(candidate.id)}
                            className="table-button reset"
                            disabled={candidate.status === 'in_progress'}
                            type="button"
                          >
                            Reset
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Candidate Details Tab */}
        {activeTab === 'candidateDetails' && selectedCandidate && (
          <div className="admin-tab-content">
            <div className="candidate-details-header">
              <button 
                onClick={() => setActiveTab('candidates')}
                className="back-button"
                type="button"
              >
                ← Back to Candidates
              </button>
              <h2>Candidate Details: {selectedCandidate.candidate.name}</h2>
            </div>
            
            <div className="candidate-info-grid">
              <div className="info-card">
                <h3>Basic Information</h3>
                <div className="info-item">
                  <label>Candidate ID:</label>
                  <span>{selectedCandidate.candidate.id}</span>
                </div>
                <div className="info-item">
                  <label>Name:</label>
                  <span>{selectedCandidate.candidate.name}</span>
                </div>
                <div className="info-item">
                  <label>Email:</label>
                  <span>{selectedCandidate.candidate.email}</span>
                </div>
                <div className="info-item">
                  <label>Status:</label>
                  <span className={`status-badge ${selectedCandidate.candidate.status}`}>
                    {selectedCandidate.candidate.status}
                  </span>
                </div>
                <div className="info-item">
                  <label>Final Decision:</label>
                  <span>{selectedCandidate.candidate.final_decision || 'N/A'}</span>
                </div>
              </div>
              
              <div className="info-card">
                <h3>Round Scores</h3>
                {Object.entries(selectedCandidate.scores || {}).map(([round, data]) => (
                  <div key={round} className="score-item">
                    <div className="score-header">
                      <span className="score-round">{round.toUpperCase()}</span>
                      <span className="score-value">{data.score?.toFixed(2) || '0.00'}</span>
                    </div>
                    <div className="score-bar">
                      <div 
                        className="score-fill"
                        style={{ width: `${(data.score || 0) * 100}%` }}
                      ></div>
                    </div>
                    <div className="score-details">
                      Status: {data.status} | Answers: {data.total_answers || 0}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            
            <div className="candidate-history">
              <h3>Interview History</h3>
              <div className="history-list">
                {selectedCandidate.history?.map((item, index) => (
                  <div key={index} className="history-item">
                    <div className="history-header">
                      <span className="history-round">{item.round}</span>
                      <span className="history-score">{item.score?.toFixed(2) || '0.00'}</span>
                    </div>
                    <div className="history-question">
                      <strong>Q:</strong> {item.question}
                    </div>
                    <div className="history-answer">
                      <strong>A:</strong> {item.answer}
                    </div>
                    <div className="history-time">
                      {new Date(item.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Questions Tab */}
        {activeTab === 'questions' && (
          <div className="admin-tab-content">
            <h2>Question Management</h2>
            
            <div className="questions-tabs">
              <button 
                className={`round-tab ${selectedRound === 'screening' ? 'active' : ''}`}
                onClick={() => setSelectedRound('screening')}
                type="button"
              >
                Screening ({questions.screening?.length || 0})
              </button>
              <button 
                className={`round-tab ${selectedRound === 'technical' ? 'active' : ''}`}
                onClick={() => setSelectedRound('technical')}
                type="button"
              >
                Technical ({questions.technical?.length || 0})
              </button>
              <button 
                className={`round-tab ${selectedRound === 'scenario' ? 'active' : ''}`}
                onClick={() => setSelectedRound('scenario')}
                type="button"
              >
                Scenario ({questions.scenario?.length || 0})
              </button>
            </div>
            
            {/* Add Question Form */}
            <div className="add-question-form">
              <h3>Add New Question</h3>
              <form onSubmit={handleAddQuestion}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Round</label>
                    <select 
                      value={newQuestion.round}
                      onChange={(e) => setNewQuestion({...newQuestion, round: e.target.value})}
                      required
                    >
                      <option value="screening">Screening</option>
                      <option value="technical">Technical</option>
                      <option value="scenario">Scenario</option>
                    </select>
                  </div>
                  
                  <div className="form-group">
                    <label>Type</label>
                    <select 
                      value={newQuestion.type}
                      onChange={(e) => setNewQuestion({...newQuestion, type: e.target.value})}
                      required
                    >
                      <option value="open-ended">Open-ended</option>
                      <option value="yes-no">Yes/No</option>
                      <option value="conceptual">Conceptual</option>
                      <option value="technical">Technical</option>
                      <option value="problem-solving">Problem-solving</option>
                      <option value="behavioral">Behavioral</option>
                    </select>
                  </div>
                  
                  {(newQuestion.round === 'technical' || newQuestion.round === 'scenario') && (
                    <div className="form-group">
                      <label>Difficulty</label>
                      <select 
                        value={newQuestion.difficulty}
                        onChange={(e) => setNewQuestion({...newQuestion, difficulty: e.target.value})}
                        required
                      >
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                      </select>
                    </div>
                  )}
                  
                  <div className="form-group">
                    <label>Weight</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="1"
                      value={newQuestion.weight}
                      onChange={(e) => setNewQuestion({...newQuestion, weight: e.target.value})}
                      required
                    />
                  </div>
                </div>
                
                <div className="form-group">
                  <label>Question Text</label>
                  <textarea
                    value={newQuestion.text}
                    onChange={(e) => setNewQuestion({...newQuestion, text: e.target.value})}
                    placeholder="Enter the question text..."
                    rows={3}
                    required
                  />
                </div>
                
                <div className="form-group">
                  <label>Keywords (comma-separated)</label>
                  <input
                    type="text"
                    value={newQuestion.keywords}
                    onChange={(e) => setNewQuestion({...newQuestion, keywords: e.target.value})}
                    placeholder="experience, skills, background, education"
                  />
                </div>
                
                <button type="submit" className="submit-button" disabled={loading}>
                  {loading ? 'Adding Question...' : 'Add Question'}
                </button>
              </form>
            </div>
            
            {/* Questions List */}
            <div className="questions-list">
              <h3>Existing Questions ({questions[selectedRound]?.length || 0})</h3>
              <div className="questions-grid">
                {questions[selectedRound]?.map((question, index) => (
                  <div key={question.id} className="question-card">
                    <div className="question-header">
                      <div className="question-id">{question.id}</div>
                      <div className="question-actions">
                        <button 
                          onClick={() => handleDeleteQuestion(selectedRound, question.id)}
                          className="delete-button"
                          type="button"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    
                    <div className="question-content">
                      <p className="question-text">{question.text}</p>
                      <div className="question-meta">
                        <span className="meta-tag">Type: {question.type}</span>
                        <span className="meta-tag">Weight: {question.weight}</span>
                        {question.difficulty && (
                          <span className="meta-tag">Difficulty: {question.difficulty}</span>
                        )}
                      </div>
                      
                      {question.keywords && question.keywords.length > 0 && (
                        <div className="question-keywords">
                          <strong>Keywords:</strong> {question.keywords.join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Configuration Tab */}
        {activeTab === 'configuration' && (
          <div className="admin-tab-content">
            <h2>System Configuration</h2>
            
            <div className="config-sections">
              {/* Thresholds Configuration */}
              <div className="config-section">
                <h3>Scoring Thresholds</h3>
                <div className="thresholds-grid">
                  {Object.entries(thresholds).map(([round, threshold]) => (
                    <div key={round} className="threshold-item">
                      <label>{round.charAt(0).toUpperCase() + round.slice(1)} Round</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="1"
                        value={threshold}
                        onChange={(e) => setThresholds({
                          ...thresholds,
                          [round]: parseFloat(e.target.value)
                        })}
                      />
                      <div className="threshold-hint">
                        Minimum score to pass: {(threshold * 100).toFixed(0)}%
                      </div>
                    </div>
                  ))}
                </div>
                <button 
                  onClick={handleUpdateThresholds}
                  className="config-button"
                  type="button"
                >
                  Update Thresholds
                </button>
              </div>
              
              {/* Benchmark Profiles */}
              <div className="config-section">
                <h3>Benchmark Profiles (KNN)</h3>
                <div className="benchmarks-list">
                  {benchmarks.map((profile, index) => (
                    <div key={index} className="benchmark-item">
                      <div className="benchmark-header">
                        <div className="benchmark-name">{profile.name}</div>
                        <button 
                          onClick={() => handleDeleteBenchmark(index)}
                          className="delete-button small"
                          disabled={benchmarks.length <= 2}
                          type="button"
                        >
                          Delete
                        </button>
                      </div>
                      <div className="benchmark-scores">
                        <div className="score-label">Screening: {profile.scores[0].toFixed(2)}</div>
                        <div className="score-label">Technical: {profile.scores[1].toFixed(2)}</div>
                        <div className="score-label">Scenario: {profile.scores[2].toFixed(2)}</div>
                      </div>
                    </div>
                  ))}
                </div>
                <button 
                  onClick={handleAddBenchmark}
                  className="config-button"
                  type="button"
                >
                  Add Benchmark Profile
                </button>
              </div>
              
              {/* System Settings */}
              <div className="config-section">
                <h3>System Settings</h3>
                <div className="settings-list">
                  <div className="setting-item">
                    <label>
                      <input
                        type="checkbox"
                        checked={settings.enable_knn || false}
                        onChange={(e) => setSettings({
                          ...settings,
                          enable_knn: e.target.checked
                        })}
                      />
                      Enable KNN Evaluation
                    </label>
                  </div>
                  <div className="setting-item">
                    <label>
                      <input
                        type="checkbox"
                        checked={settings.enable_branching || false}
                        onChange={(e) => setSettings({
                          ...settings,
                          enable_branching: e.target.checked
                        })}
                      />
                      Enable Question Branching
                    </label>
                  </div>
                  <div className="setting-item">
                    <label>
                      <input
                        type="checkbox"
                        checked={settings.auto_evaluation || false}
                        onChange={(e) => setSettings({
                          ...settings,
                          auto_evaluation: e.target.checked
                        })}
                      />
                      Auto Evaluation
                    </label>
                  </div>
                  <div className="setting-item">
                    <label>Max Questions per Round</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={settings.max_questions_per_round || 5}
                      onChange={(e) => setSettings({
                        ...settings,
                        max_questions_per_round: parseInt(e.target.value)
                      })}
                    />
                  </div>
                  <div className="setting-item">
                    <label>Interview Time Limit (seconds)</label>
                    <input
                      type="number"
                      min="60"
                      max="7200"
                      value={settings.interview_time_limit || 3600}
                      onChange={(e) => setSettings({
                        ...settings,
                        interview_time_limit: parseInt(e.target.value)
                      })}
                    />
                  </div>
                </div>
                <button 
                  onClick={handleUpdateSettings}
                  className="config-button"
                  type="button"
                >
                  Update Settings
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Analytics Tab */}
        {activeTab === 'analytics' && analytics && (
          <div className="admin-tab-content">
            <h2>Performance Analytics</h2>
            
            {/* Summary Stats */}
            <div className="analytics-summary">
              <div className="analytics-stat">
                <div className="stat-value">{analytics.summary.total_candidates}</div>
                <div className="stat-label">Total Candidates</div>
              </div>
              <div className="analytics-stat">
                <div className="stat-value">{analytics.summary.average_overall_score?.toFixed(2) || '0.00'}</div>
                <div className="stat-label">Avg Overall Score</div>
              </div>
              <div className="analytics-stat">
                <div className="stat-value">{analytics.summary.min_overall_score?.toFixed(2) || '0.00'}</div>
                <div className="stat-label">Min Score</div>
              </div>
              <div className="analytics-stat">
                <div className="stat-value">{analytics.summary.max_overall_score?.toFixed(2) || '0.00'}</div>
                <div className="stat-label">Max Score</div>
              </div>
            </div>
            
            {/* Round Statistics */}
            <div className="round-analytics">
              <h3>Round-wise Performance</h3>
              <div className="round-stats-grid">
                {Object.entries(analytics.round_statistics || {}).map(([round, stats]) => (
                  <div key={round} className="round-stat-card">
                    <h4>{round.charAt(0).toUpperCase() + round.slice(1)}</h4>
                    <div className="stat-details">
                      <div className="stat-row">
                        <span>Average:</span>
                        <span>{stats.average?.toFixed(2) || '0.00'}</span>
                      </div>
                      <div className="stat-row">
                        <span>Minimum:</span>
                        <span>{stats.min?.toFixed(2) || '0.00'}</span>
                      </div>
                      <div className="stat-row">
                        <span>Maximum:</span>
                        <span>{stats.max?.toFixed(2) || '0.00'}</span>
                      </div>
                      <div className="stat-row">
                        <span>Candidates:</span>
                        <span>{stats.count || 0}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            
            {/* Decision Distribution */}
            <div className="decision-distribution">
              <h3>Decision Distribution</h3>
              <div className="distribution-chart">
                {Object.entries(analytics.decision_distribution || {}).map(([decision, count]) => (
                  <div key={decision} className="distribution-item">
                    <div className="distribution-label">
                      {decision.charAt(0).toUpperCase() + decision.slice(1)}
                    </div>
                    <div className="distribution-bar">
                      <div 
                        className="distribution-fill"
                        style={{ 
                          width: `${(count / analytics.summary.total_candidates) * 100 || 0}%`
                        }}
                      ></div>
                    </div>
                    <div className="distribution-count">{count}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;