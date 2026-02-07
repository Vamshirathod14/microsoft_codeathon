import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './App.css';

// Configure axios
const API_BASE_URL = 'http://localhost:5000/api';
axios.interceptors.request.use(config => {
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const App = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [candidateData, setCandidateData] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [currentAnswer, setCurrentAnswer] = useState('');
  const [interviewStatus, setInterviewStatus] = useState(null);
  const [interviewHistory, setInterviewHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [questionNumber, setQuestionNumber] = useState(1);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [showHistory, setShowHistory] = useState(false);

  // Auth state
  const [loginData, setLoginData] = useState({
    email: '',
    password: ''
  });
  
  const [registerData, setRegisterData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: ''
  });

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (token) {
      checkAuthStatus();
    }
  }, []);

  const checkAuthStatus = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/candidate-status`);
      setCandidateData(response.data);
      setIsAuthenticated(true);
      if (response.data.status === 'in_progress') {
        startOrResumeInterview();
      }
    } catch (error) {
      console.error('Auth check failed:', error);
      localStorage.removeItem('access_token');
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    
    try {
      const response = await axios.post(`${API_BASE_URL}/login`, loginData);
      localStorage.setItem('access_token', response.data.access_token);
      setCandidateData({
        id: response.data.candidate_id,
        name: response.data.name,
        email: response.data.email
      });
      setIsAuthenticated(true);
      setMessage('Login successful!');
      
      // Start interview
      setTimeout(() => {
        startOrResumeInterview();
      }, 1000);
    } catch (error) {
      setMessage(error.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    
    if (registerData.password !== registerData.confirmPassword) {
      setMessage('Passwords do not match');
      setLoading(false);
      return;
    }
    
    try {
      await axios.post(`${API_BASE_URL}/register`, {
        name: registerData.name,
        email: registerData.email,
        password: registerData.password
      });
      
      setMessage('Registration successful! Please login.');
      setIsRegistering(false);
      setLoginData({
        email: registerData.email,
        password: ''
      });
    } catch (error) {
      setMessage(error.response?.data?.error || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const startOrResumeInterview = async () => {
    try {
      const response = await axios.post(`${API_BASE_URL}/start-interview`);
      setCurrentQuestion(response.data.question);
      setQuestionNumber(response.data.question_number);
      setTotalQuestions(response.data.total_questions);
      setInterviewStatus({
        currentRound: response.data.current_round,
        roundStatus: response.data.round_status
      });
    } catch (error) {
      console.error('Failed to start interview:', error);
    }
  };

  const submitAnswer = async () => {
    if (!currentAnswer.trim()) {
      setMessage('Please provide an answer');
      return;
    }
    
    setLoading(true);
    setMessage('');
    
    try {
      const response = await axios.post(`${API_BASE_URL}/submit-answer`, {
        answer: currentAnswer,
        question_id: currentQuestion.id
      });
      
      if (response.data.status === 'continue') {
        setCurrentQuestion(response.data.next_question);
        setQuestionNumber(response.data.question_number);
        setCurrentAnswer('');
        setMessage(`Score for last question: ${response.data.score.toFixed(2)}`);
      } else if (response.data.status === 'round_passed') {
        setInterviewStatus(prev => ({
          ...prev,
          currentRound: response.data.next_round
        }));
        setCurrentQuestion(response.data.next_question);
        setQuestionNumber(response.data.question_number);
        setTotalQuestions(response.data.total_questions);
        setCurrentAnswer('');
        setMessage(`Round passed! Average score: ${response.data.average_score.toFixed(2)}`);
      } else if (response.data.status === 'round_failed') {
        setInterviewStatus(prev => ({
          ...prev,
          status: 'rejected'
        }));
        setMessage(`Round failed. ${response.data.explanation}`);
        // Refresh candidate status
        setTimeout(() => checkAuthStatus(), 1000);
      } else if (response.data.status === 'interview_complete') {
        setInterviewStatus({
          status: response.data.status,
          final_decision: response.data.final_decision,
          explanation: response.data.explanation,
          strengths: response.data.strengths,
          improvement_areas: response.data.improvement_areas,
          scores: response.data.scores,
          overall_score: response.data.overall_score
        });
        setCurrentQuestion(null);
        setMessage('Interview completed!');
        // Refresh candidate status
        setTimeout(() => checkAuthStatus(), 1000);
      }
    } catch (error) {
      setMessage(error.response?.data?.error || 'Failed to submit answer');
    } finally {
      setLoading(false);
    }
  };

  const loadInterviewHistory = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/interview-history`);
      setInterviewHistory(response.data.history);
      setShowHistory(true);
    } catch (error) {
      console.error('Failed to load history:', error);
    }
  };

  const resetInterview = async () => {
    try {
      await axios.post(`${API_BASE_URL}/reset-interview`);
      setMessage('Interview reset. Starting fresh...');
      setTimeout(() => {
        startOrResumeInterview();
        checkAuthStatus();
      }, 1000);
    } catch (error) {
      setMessage('Failed to reset interview');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    setIsAuthenticated(false);
    setCandidateData(null);
    setCurrentQuestion(null);
    setInterviewStatus(null);
    setMessage('');
  };

  const getRoundName = (round) => {
    const names = {
      'screening': 'Screening Round',
      'technical': 'Technical Evaluation',
      'scenario': 'Scenario/Problem-Solving'
    };
    return names[round] || round;
  };

  const getStatusColor = (status) => {
    const colors = {
      'selected': '#10b981',
      'waitlisted': '#f59e0b',
      'rejected': '#ef4444',
      'in_progress': '#3b82f6'
    };
    return colors[status] || '#6b7280';
  };

  const getRoundColor = (round) => {
    const colors = {
      'screening': '#8b5cf6',
      'technical': '#3b82f6',
      'scenario': '#10b981'
    };
    return colors[round] || '#6b7280';
  };

  // Authentication Forms
  if (!isAuthenticated) {
    return (
      <div className="app-container auth-container">
        <div className="auth-wrapper">
          <div className="auth-card">
            <h1 className="auth-title">AI Multi-Round Interview System</h1>
            
            <div className="auth-tabs">
              <button 
                className={`auth-tab ${!isRegistering ? 'active' : ''}`}
                onClick={() => setIsRegistering(false)}
              >
                Login
              </button>
              <button 
                className={`auth-tab ${isRegistering ? 'active' : ''}`}
                onClick={() => setIsRegistering(true)}
              >
                Register
              </button>
            </div>
            
            {isRegistering ? (
              <form className="auth-form" onSubmit={handleRegister}>
                <div className="form-group">
                  <label>Full Name</label>
                  <input
                    type="text"
                    placeholder="John Doe"
                    value={registerData.name}
                    onChange={(e) => setRegisterData({...registerData, name: e.target.value})}
                    required
                  />
                </div>
                
                <div className="form-group">
                  <label>Email Address</label>
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={registerData.email}
                    onChange={(e) => setRegisterData({...registerData, email: e.target.value})}
                    required
                  />
                </div>
                
                <div className="form-group">
                  <label>Password</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={registerData.password}
                    onChange={(e) => setRegisterData({...registerData, password: e.target.value})}
                    required
                  />
                </div>
                
                <div className="form-group">
                  <label>Confirm Password</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={registerData.confirmPassword}
                    onChange={(e) => setRegisterData({...registerData, confirmPassword: e.target.value})}
                    required
                  />
                </div>
                
                <button type="submit" className="auth-button" disabled={loading}>
                  {loading ? 'Creating Account...' : 'Create Account'}
                </button>
              </form>
            ) : (
              <form className="auth-form" onSubmit={handleLogin}>
                <div className="form-group">
                  <label>Email Address</label>
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={loginData.email}
                    onChange={(e) => setLoginData({...loginData, email: e.target.value})}
                    required
                  />
                </div>
                
                <div className="form-group">
                  <label>Password</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={loginData.password}
                    onChange={(e) => setLoginData({...loginData, password: e.target.value})}
                    required
                  />
                </div>
                
                <button type="submit" className="auth-button" disabled={loading}>
                  {loading ? 'Logging in...' : 'Login'}
                </button>
              </form>
            )}
            
            {message && (
              <div className={`auth-message ${message.includes('success') ? 'success' : 'error'}`}>
                {message}
              </div>
            )}
            
            <div className="auth-features">
              <h3>System Features:</h3>
              <ul>
                <li>• Three-round interview process (Screening, Technical, Scenario)</li>
                <li>• Intelligent pass/fail decisions with scoring</li>
                <li>• Branching questions based on performance</li>
                <li>• KNN-based similarity evaluation</li>
                <li>• Real-time feedback and scoring</li>
                <li>• Explainable decision outcomes</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Main Application
  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="header-content">
          <div className="header-logo">
            <h1>AI Interview System</h1>
            <div className="candidate-info">
              <span className="candidate-name">Candidate: {candidateData?.name}</span>
              <span className="candidate-id">ID: {candidateData?.id}</span>
            </div>
          </div>
          
          <div className="header-actions">
            <button 
              onClick={loadInterviewHistory} 
              className="header-button secondary"
            >
              View History
            </button>
            <button 
              onClick={resetInterview} 
              className="header-button secondary"
            >
              Reset Interview
            </button>
            <button 
              onClick={handleLogout} 
              className="header-button logout"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {/* Status Dashboard */}
        <div className="dashboard">
          <div className="dashboard-card status-card">
            <div className="card-header">
              <h3>Interview Status</h3>
              <span 
                className="status-badge" 
                style={{ backgroundColor: getStatusColor(candidateData?.status) }}
              >
                {candidateData?.status?.replace('_', ' ').toUpperCase()}
              </span>
            </div>
            
            {candidateData?.final_decision && (
              <div className="final-decision">
                <div className="decision-label">Final Decision:</div>
                <div className="decision-value">{candidateData.final_decision}</div>
              </div>
            )}
            
            {interviewStatus?.currentRound && (
              <div className="current-round">
                <div className="round-label">Current Round:</div>
                <div className="round-value">
                  <span 
                    className="round-dot" 
                    style={{ backgroundColor: getRoundColor(interviewStatus.currentRound) }}
                  ></span>
                  {getRoundName(interviewStatus.currentRound)}
                </div>
              </div>
            )}
          </div>
          
          <div className="dashboard-card progress-card">
            <h3>Progress Tracker</h3>
            <div className="progress-tracker">
              {['screening', 'technical', 'scenario'].map((round, index) => {
                const score = candidateData?.scores?.[round] || 0;
                const status = candidateData?.round_statuses?.[round] || 'pending';
                const isCurrent = interviewStatus?.currentRound === round;
                
                return (
                  <div key={round} className="progress-item">
                    <div className="progress-header">
                      <div className="progress-title">
                        <span 
                          className="progress-number"
                          style={{ backgroundColor: getRoundColor(round) }}
                        >
                          {index + 1}
                        </span>
                        <span>{getRoundName(round)}</span>
                      </div>
                      <div className="progress-status">
                        {status === 'passed' && <span className="status-passed">✓ Passed</span>}
                        {status === 'failed' && <span className="status-failed">✗ Failed</span>}
                        {isCurrent && <span className="status-current">● In Progress</span>}
                      </div>
                    </div>
                    
                    <div className="progress-bar">
                      <div 
                        className="progress-fill"
                        style={{ 
                          width: `${Math.min(score * 100, 100)}%`,
                          backgroundColor: getRoundColor(round)
                        }}
                      ></div>
                    </div>
                    
                    <div className="progress-details">
                      <span>Status: {status}</span>
                      <span>Score: {score.toFixed(2)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          
          <div className="dashboard-card actions-card">
            <h3>Quick Actions</h3>
            <div className="action-buttons">
              {currentQuestion ? (
                <button 
                  onClick={startOrResumeInterview}
                  className="action-button primary"
                >
                  <span className="button-icon">▶</span>
                  <div className="button-content">
                    <div className="button-title">Continue Interview</div>
                    <div className="button-subtitle">
                      Question {questionNumber} of {totalQuestions}
                    </div>
                  </div>
                  <span className="button-arrow">→</span>
                </button>
              ) : (
                <button 
                  onClick={startOrResumeInterview}
                  className="action-button primary"
                >
                  <span className="button-icon">▶</span>
                  <div className="button-content">
                    <div className="button-title">Start Interview</div>
                    <div className="button-subtitle">Begin or resume your interview</div>
                  </div>
                  <span className="button-arrow">→</span>
                </button>
              )}
              
              <button 
                onClick={loadInterviewHistory}
                className="action-button secondary"
              >
                <span className="button-icon">📊</span>
                <div className="button-content">
                  <div className="button-title">View History</div>
                  <div className="button-subtitle">Review your previous answers</div>
                </div>
                <span className="button-arrow">→</span>
              </button>
              
              <button 
                onClick={resetInterview}
                className="action-button warning"
              >
                <span className="button-icon">🔄</span>
                <div className="button-content">
                  <div className="button-title">Reset Interview</div>
                  <div className="button-subtitle">Start a fresh interview session</div>
                </div>
                <span className="button-arrow">→</span>
              </button>
            </div>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="content-grid">
          {/* Interview Panel */}
          <div className="interview-panel">
            {currentQuestion ? (
              <div className="interview-card">
                {/* Question Header */}
                <div 
                  className="question-header"
                  style={{ backgroundColor: `${getRoundColor(interviewStatus?.currentRound)}20` }}
                >
                  <div className="header-content">
                    <div>
                      <h2>{getRoundName(interviewStatus?.currentRound)}</h2>
                      <p className="question-counter">
                        Question {questionNumber} of {totalQuestions}
                      </p>
                    </div>
                    <div className="question-tags">
                      <span className="tag">{currentQuestion.type}</span>
                      {currentQuestion.difficulty && (
                        <span className="tag">{currentQuestion.difficulty}</span>
                      )}
                    </div>
                  </div>
                  
                  {/* Progress Dots */}
                  <div className="progress-dots">
                    {Array.from({ length: totalQuestions }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`progress-dot ${idx < questionNumber ? 'active' : ''}`}
                        style={{ 
                          backgroundColor: idx < questionNumber 
                            ? getRoundColor(interviewStatus?.currentRound) 
                            : '#e5e7eb' 
                        }}
                      ></div>
                    ))}
                  </div>
                </div>
                
                {/* Question Content */}
                <div className="question-content">
                  <div className="question-section">
                    <div className="question-icon">❓</div>
                    <div className="question-text">
                      <h3>Question:</h3>
                      <p>{currentQuestion.text}</p>
                    </div>
                  </div>
                  
                  <div className="question-details">
                    <div className="details-label">Question Details:</div>
                    <div className="details-tags">
                      <span className="detail-tag">
                        Weight: {currentQuestion.weight}
                      </span>
                      {currentQuestion.keywords && (
                        <span className="detail-tag">
                          Keywords: {currentQuestion.keywords.slice(0, 2).join(', ')}
                          {currentQuestion.keywords.length > 2 && '...'}
                        </span>
                      )}
                    </div>
                  </div>
                  
                  {/* Answer Area */}
                  <div className="answer-section">
                    <label>Your Answer</label>
                    <textarea
                      value={currentAnswer}
                      onChange={(e) => setCurrentAnswer(e.target.value)}
                      placeholder="Type your detailed answer here..."
                      rows={6}
                      disabled={loading}
                    />
                    <div className="answer-hint">
                      Provide a comprehensive answer. Longer, well-structured answers typically score higher.
                    </div>
                  </div>
                  
                  {/* Action Buttons */}
                  <div className="action-section">
                    <div className="message-area">
                      {message && (
                        <div className={`message ${message.includes('failed') ? 'error' : 'success'}`}>
                          {message}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={submitAnswer}
                      disabled={loading || !currentAnswer.trim()}
                      className="submit-button"
                    >
                      {loading ? 'Processing...' : 'Submit Answer →'}
                    </button>
                  </div>
                </div>
              </div>
            ) : interviewStatus?.status === 'interview_complete' ? (
              <div className="results-card">
                {/* Results Header */}
                <div 
                  className="results-header"
                  style={{ 
                    backgroundColor: interviewStatus.final_decision === 'Selected' 
                      ? '#d1fae5' 
                      : interviewStatus.final_decision === 'Waitlisted'
                      ? '#fef3c7'
                      : '#fee2e2'
                  }}
                >
                  <div className="results-icon">
                    {interviewStatus.final_decision === 'Selected' ? '🎉' :
                     interviewStatus.final_decision === 'Waitlisted' ? '⏰' : '❌'}
                  </div>
                  <div>
                    <h2>Interview Completed</h2>
                    <p>Final decision has been made</p>
                  </div>
                </div>
                
                {/* Results Content */}
                <div className="results-content">
                  <div className="decision-card">
                    <div className="decision-header">
                      <div>
                        <h3>{interviewStatus.final_decision}</h3>
                        <p className="decision-explanation">
                          {interviewStatus.explanation}
                        </p>
                      </div>
                      <div className="overall-score">
                        {interviewStatus.overall_score?.toFixed(2)}
                      </div>
                    </div>
                    <div className="score-label">Overall Score</div>
                  </div>
                  
                  {/* Strengths & Improvements */}
                  <div className="analysis-grid">
                    {interviewStatus.strengths && interviewStatus.strengths.length > 0 && (
                      <div className="analysis-card strengths">
                        <h4>Strengths</h4>
                        <ul>
                          {interviewStatus.strengths.map((strength, index) => (
                            <li key={index}>
                              <span className="bullet">•</span>
                              {strength}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    
                    {interviewStatus.improvement_areas && interviewStatus.improvement_areas.length > 0 && (
                      <div className="analysis-card improvements">
                        <h4>Areas for Improvement</h4>
                        <ul>
                          {interviewStatus.improvement_areas.map((area, index) => (
                            <li key={index}>
                              <span className="bullet">•</span>
                              {area}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  
                  {/* Detailed Scores */}
                  <div className="scores-card">
                    <h4>Round-wise Performance</h4>
                    <div className="scores-grid">
                      {Object.entries(interviewStatus.scores || {}).map(([round, score]) => (
                        <div key={round} className="score-item">
                          <div className="score-header">
                            <span className="score-round">{getRoundName(round)}</span>
                            <span className="score-value">{score.toFixed(2)}</span>
                          </div>
                          <div className="score-bar">
                            <div 
                              className="score-fill"
                              style={{ 
                                width: `${score * 100}%`,
                                backgroundColor: getRoundColor(round)
                              }}
                            ></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  
                  {/* Action Button */}
                  <div className="results-action">
                    <button
                      onClick={resetInterview}
                      className="reset-button"
                    >
                      🔄 Start New Interview
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="welcome-card">
                <div className="welcome-icon">🎯</div>
                <h2>Ready for Your Interview?</h2>
                <p>
                  Start your multi-round interview process. Each round will test different 
                  aspects of your skills and knowledge.
                </p>
                <button
                  onClick={startOrResumeInterview}
                  className="start-button"
                >
                  ▶ Start Interview
                </button>
              </div>
            )}
          </div>
          
          {/* Side Panel */}
          <div className="side-panel">
            {/* Candidate Info */}
            <div className="side-card">
              <h3>Candidate Information</h3>
              <div className="info-list">
                <div className="info-item">
                  <span className="info-icon">👤</span>
                  <div className="info-content">
                    <div className="info-label">Name</div>
                    <div className="info-value">{candidateData?.name}</div>
                  </div>
                </div>
                <div className="info-item">
                  <span className="info-icon">✉️</span>
                  <div className="info-content">
                    <div className="info-label">Email</div>
                    <div className="info-value">{candidateData?.email}</div>
                  </div>
                </div>
                <div className="info-item">
                  <span className="info-icon">🏆</span>
                  <div className="info-content">
                    <div className="info-label">Candidate ID</div>
                    <div className="info-value">{candidateData?.id}</div>
                  </div>
                </div>
              </div>
            </div>
            
            {/* Interview Tips */}
            <div className="side-card">
              <h3>Interview Tips</h3>
              <div className="tips-list">
                <div className="tip-item">
                  <div className="tip-icon">💡</div>
                  <div className="tip-content">
                    <div className="tip-title">Be Specific</div>
                    <div className="tip-text">Use concrete examples from your experience</div>
                  </div>
                </div>
                <div className="tip-item">
                  <div className="tip-icon">📝</div>
                  <div className="tip-content">
                    <div className="tip-title">Structure Your Answers</div>
                    <div className="tip-text">Use STAR method for scenario questions</div>
                  </div>
                </div>
                <div className="tip-item">
                  <div className="tip-icon">🔥</div>
                  <div className="tip-content">
                    <div className="tip-title">Show Enthusiasm</div>
                    <div className="tip-text">Demonstrate passion for the role</div>
                  </div>
                </div>
                <div className="tip-item">
                  <div className="tip-icon">❓</div>
                  <div className="tip-content">
                    <div className="tip-title">Ask Questions</div>
                    <div className="tip-text">Prepare thoughtful questions about the role</div>
                  </div>
                </div>
              </div>
            </div>
            
            {/* System Status */}
            <div className="side-card">
              <h3>System Status</h3>
              <div className="status-list">
                <div className="status-item">
                  <span>Backend API</span>
                  <span className="status-indicator active">Connected</span>
                </div>
                <div className="status-item">
                  <span>AI Scoring</span>
                  <span className="status-indicator active">Active</span>
                </div>
                <div className="status-item">
                  <span>KNN Analysis</span>
                  <span className="status-indicator active">Ready</span>
                </div>
                <div className="status-item">
                  <span>Data Storage</span>
                  <span className="status-indicator">In-Memory</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* History Modal */}
      {showHistory && interviewHistory.length > 0 && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Interview History</h3>
                <p>Review all your previous answers and scores</p>
              </div>
              <button
                onClick={() => setShowHistory(false)}
                className="modal-close"
              >
                ×
              </button>
            </div>
            
            <div className="modal-body">
              <div className="history-list">
                {interviewHistory.map((item, index) => (
                  <div key={index} className="history-item">
                    <div className="history-header">
                      <div>
                        <span 
                          className="history-round"
                          style={{ 
                            backgroundColor: `${getRoundColor(item.round)}20`,
                            color: getRoundColor(item.round)
                          }}
                        >
                          {getRoundName(item.round)}
                        </span>
                        <h4>{item.question}</h4>
                      </div>
                      <div 
                        className="history-score"
                        style={{ 
                          backgroundColor: item.score >= 0.8 ? '#d1fae5' :
                                        item.score >= 0.6 ? '#fef3c7' : '#fee2e2',
                          color: item.score >= 0.8 ? '#065f46' :
                                item.score >= 0.6 ? '#92400e' : '#991b1b'
                        }}
                      >
                        {item.score.toFixed(2)}
                      </div>
                    </div>
                    
                    <div className="history-answer">
                      <div className="answer-label">Your Answer:</div>
                      <div className="answer-text">{item.answer}</div>
                    </div>
                    
                    <div className="history-time">
                      {new Date(item.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            
            <div className="modal-footer">
              <div className="history-summary">
                Total Answers: <strong>{interviewHistory.length}</strong>
              </div>
              <button
                onClick={() => setShowHistory(false)}
                className="modal-button"
              >
                Close History
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;