import React, { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { defaultSong } from '../store/songSlice';
import { updateUser } from '../store/userSlice';
import defaultProfilePic from '../assets/default.png';
import axios from 'axios';

const UserProfile = () => {
  const { user } = useSelector((state) => state.user);
  // Library stats come from the loaded songs/playlists, not the user record.
  const userSongs = useSelector((state) => state.songs.list).filter((s) => s.id !== defaultSong.id);
  const userPlaylists = useSelector((state) => state.playlists.list);
  const dispatch = useDispatch();
  
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: user?.name || '',
    newPassword: '',
    confirmPassword: ''
  });
  const [isUpdating, setIsUpdating] = useState(false);
  const [showPasswordFields, setShowPasswordFields] = useState(false);
  const API_URL = import.meta.env.VITE_BACKEND_URL;

  // ✅ Check if user is in guest mode
  const isGuestUser = user?.id === -1;

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center px-4">
        <div className="text-center">
          <div className="w-12 h-12 sm:w-16 sm:h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-400 text-base sm:text-lg">Loading profile...</p>
        </div>
      </div>
    );
  }

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const calculateDaysOnPlatform = () => {
    const createdDate = new Date(user.createdAt);
    const today = new Date();
    const diffTime = Math.abs(today - createdDate);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  // ✅ NEW: Show alert for guest users trying to edit
  const showGuestAlert = () => {
    alert('This feature is not available in guest mode');
  };

  const handleEditToggle = () => {
    // ✅ Block edit for guest users
    if (isGuestUser) {
      showGuestAlert();
      return;
    }

    if (isEditing) {
      setEditForm({
        name: user?.name || '',
        newPassword: '',
        confirmPassword: ''
      });
      setShowPasswordFields(false);
    }
    setIsEditing(!isEditing);
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    
    // ✅ Double-check guest mode (should not happen if button is disabled, but safety check)
    if (isGuestUser) {
      showGuestAlert();
      return;
    }

    setIsUpdating(true);

    try {
      const updateData = {};
      
      if (editForm.name.trim() && editForm.name.trim() !== user.name) {
        updateData.name = editForm.name.trim();
      }

      if (showPasswordFields && editForm.newPassword) {
        if (editForm.newPassword !== editForm.confirmPassword) {
          alert('Passwords do not match!');
          setIsUpdating(false);
          return;
        }
        if (editForm.newPassword.length < 6) {
          alert('Password must be at least 6 characters long!');
          setIsUpdating(false);
          return;
        }
        updateData.password = editForm.newPassword;
      }

      if (Object.keys(updateData).length === 0) {
        setIsEditing(false);
        setIsUpdating(false);
        return;
      }

      const accessToken = localStorage.getItem('accessToken');
      const response = await axios.patch(
        `${API_URL}/user/me`,
        updateData,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          }
        }
      );

      dispatch(updateUser(response.data));

      // Success notification
      const successDiv = document.createElement('div');
      successDiv.innerHTML = `
        <div class="fixed top-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-auto bg-green-600 text-white px-4 sm:px-6 py-3 rounded-lg shadow-lg z-[60] flex items-center space-x-2">
          <svg class="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
            <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"></path>
          </svg>
          <span class="text-sm sm:text-base">Profile updated successfully!</span>
        </div>
      `;
      document.body.appendChild(successDiv);
      setTimeout(() => {
        document.body.removeChild(successDiv);
      }, 3000);

      setIsEditing(false);
      setShowPasswordFields(false);
      setEditForm({
        name: response.data.name || '',
        newPassword: '',
        confirmPassword: ''
      });

    } catch (error) {
      console.error('Error updating profile:', error);
      
      const errorDiv = document.createElement('div');
      errorDiv.innerHTML = `
        <div class="fixed top-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-auto bg-red-600 text-white px-4 sm:px-6 py-3 rounded-lg shadow-lg z-[60] flex items-center space-x-2">
          <svg class="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
            <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd"></path>
          </svg>
          <span class="text-sm sm:text-base">Failed to update profile. Please try again.</span>
        </div>
      `;
      document.body.appendChild(errorDiv);
      setTimeout(() => {
        document.body.removeChild(errorDiv);
      }, 3000);
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 px-4 py-6 sm:p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2">User Profile</h1>
          <p className="text-sm sm:text-base text-gray-400">
            {isGuestUser 
              ? '👤 Guest Mode - Limited features available' 
              : 'Manage your account settings and change password by clicking on Edit profile'}
          </p>
        </div>

        {/* Main Profile Card */}
        <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-xl sm:rounded-2xl shadow-2xl overflow-hidden border border-gray-700">
          {/* Cover Section */}
          <div className={`h-16 sm:h-20 relative ${isGuestUser ? 'bg-gradient-to-r from-gray-600 via-gray-700 to-gray-800' : 'bg-gradient-to-r from-blue-600 via-blue-700 to-blue-800'}`}>
            <div className="absolute inset-0 bg-black bg-opacity-20"></div>
            <div className="absolute top-3 right-3 sm:top-4 sm:right-4">
              {!isEditing ? (
                <button
                  onClick={handleEditToggle}
                  disabled={isGuestUser} // ✅ Disable for guest users
                  className={`px-3 py-2 sm:px-4 sm:py-2 backdrop-blur-sm text-white rounded-lg flex items-center space-x-1 sm:space-x-2 text-sm sm:text-base transition-all duration-200 ${
                    isGuestUser
                      ? 'bg-gray-600 bg-opacity-40 cursor-not-allowed opacity-60'
                      : 'bg-white bg-opacity-20 hover:bg-opacity-30'
                  }`}
                  title={isGuestUser ? 'Not available in guest mode' : 'Edit Profile'}
                >
                  <svg className="w-3 h-3 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  <span className="hidden sm:inline">Edit Profile</span>
                  <span className="sm:hidden">Edit</span>
                </button>
              ) : (
                <button
                  onClick={handleEditToggle}
                  disabled={isUpdating}
                  className="px-3 py-2 bg-gray-600 bg-opacity-80 backdrop-blur-sm text-white rounded-lg hover:bg-gray-500 transition-all duration-200 text-sm"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>

          {/* Profile Content */}
          <div className="p-4 sm:p-6 lg:p-8">
            <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
              {/* Left Column - Profile Info */}
              <div className="lg:w-1/2">
                {/* Profile Picture and Basic Info */}
                <div className="flex flex-col sm:flex-row items-center sm:items-start space-y-4 sm:space-y-0 sm:space-x-4 lg:space-x-6 mb-6 sm:mb-8">
                  <div className="relative flex-shrink-0">
                    <img
                      src={user.profilePic || defaultProfilePic}
                      alt="Profile"
                      className={`w-20 h-20 sm:w-24 sm:h-24 rounded-xl sm:rounded-2xl object-cover border-4 shadow-lg ${
                        isGuestUser ? 'border-gray-500 opacity-75' : 'border-gray-600'
                      }`}
                      onError={(e) => {
                        e.target.src = defaultProfilePic;
                      }}
                    />
                    <div className={`absolute -bottom-1 -right-1 sm:-bottom-2 sm:-right-2 w-5 h-5 sm:w-6 sm:h-6 border-2 rounded-full ${
                      isGuestUser ? 'bg-gray-500 border-gray-800' : 'bg-green-500 border-gray-800'
                    }`}></div>
                  </div>
                  
                  <div className="flex-1 text-center sm:text-left w-full">
                    {!isEditing ? (
                      <>
                        <h2 className="text-xl sm:text-2xl font-bold text-white mb-1">
                          {isGuestUser ? '👤 Guest User' : user.name}
                        </h2>
                        <p className="text-gray-400 mb-2 break-all sm:break-normal">
                          {isGuestUser ? 'No email (Guest Mode)' : user.email}
                        </p>
                        <div className="flex flex-wrap justify-center sm:justify-start items-center gap-2">
                          {isGuestUser ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-600 text-gray-200">
                              <svg className="w-3 h-3 mr-1" fill="currentColor" viewBox="0 0 20 20">
                                <path d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" />
                              </svg>
                              Guest Mode
                            </span>
                          ) : (
                            <>
                              {user.isEmailVerified && (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                                  <svg className="w-3 h-3 mr-1" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                                  </svg>
                                  Verified
                                </span>
                              )}
                              {user.isGoogleUser && (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                                  <svg className="w-3 h-3 mr-1" viewBox="0 0 24 24">
                                    <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                    <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                    <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                                    <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                                  </svg>
                                  Google
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    ) : (
                      <form onSubmit={handleUpdateProfile} className="space-y-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-300 mb-2">Name</label>
                          <input
                            type="text"
                            value={editForm.name}
                            onChange={(e) => setEditForm(prev => ({ ...prev, name: e.target.value }))}
                            className="w-full px-3 py-3 sm:py-2 text-base bg-gray-700 text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 border border-gray-600"
                            placeholder="Enter your name"
                            required
                          />
                        </div>
                        
                        <div className="space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <label className="text-sm font-medium text-gray-300">Change Password</label>
                            <button
                              type="button"
                              onClick={() => setShowPasswordFields(!showPasswordFields)}
                              className="text-blue-400 hover:text-blue-300 text-sm text-left sm:text-right"
                            >
                              {showPasswordFields ? 'Cancel' : 'Change Password'}
                            </button>
                          </div>
                          
                          {showPasswordFields && (
                            <div className="space-y-3">
                              <input
                                type="password"
                                value={editForm.newPassword}
                                onChange={(e) => setEditForm(prev => ({ ...prev, newPassword: e.target.value }))}
                                className="w-full px-3 py-3 sm:py-2 text-base bg-gray-700 text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 border border-gray-600"
                                placeholder="Enter new password"
                                minLength={6}
                              />
                              <input
                                type="password"
                                value={editForm.confirmPassword}
                                onChange={(e) => setEditForm(prev => ({ ...prev, confirmPassword: e.target.value }))}
                                className="w-full px-3 py-3 sm:py-2 text-base bg-gray-700 text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 border border-gray-600"
                                placeholder="Confirm new password"
                                minLength={6}
                              />
                              {editForm.newPassword && editForm.confirmPassword && editForm.newPassword !== editForm.confirmPassword && (
                                <p className="text-red-400 text-sm">Passwords do not match</p>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="pt-4">
                          <button
                            type="submit"
                            disabled={isUpdating}
                            className={`w-full sm:w-auto px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-all duration-200 flex items-center justify-center space-x-2 font-medium ${isUpdating ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            {isUpdating ? (
                              <>
                                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                <span>Updating...</span>
                              </>
                            ) : (
                              <>
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span>Save Changes</span>
                              </>
                            )}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>

                {/* Account Details */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-white mb-4">Account Details</h3>
                  <div className="grid grid-cols-1 gap-3 sm:gap-4">
                    <div className={`p-3 sm:p-4 rounded-lg sm:rounded-xl ${isGuestUser ? 'bg-gray-600' : 'bg-gray-700'}`}>
                      <p className="text-gray-400 text-xs sm:text-sm">User ID</p>
                      <p className="text-white font-medium text-sm sm:text-base">
                        {isGuestUser ? '👤 Guest' : `#${user.id}`}
                      </p>
                    </div>
                    <div className={`p-3 sm:p-4 rounded-lg sm:rounded-xl ${isGuestUser ? 'bg-gray-600' : 'bg-gray-700'}`}>
                      <p className="text-gray-400 text-xs sm:text-sm">Member Since</p>
                      <p className="text-white font-medium text-sm sm:text-base">
                        {isGuestUser ? 'Guest Session' : formatDate(user.createdAt)}
                      </p>
                    </div>
                    <div className={`p-3 sm:p-4 rounded-lg sm:rounded-xl ${isGuestUser ? 'bg-gray-600' : 'bg-gray-700'}`}>
                      <p className="text-gray-400 text-xs sm:text-sm">Days on Platform</p>
                      <p className="text-white font-medium text-sm sm:text-base">
                        {isGuestUser ? '0 days' : `${calculateDaysOnPlatform()} days`}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column - Stats */}
              <div className="lg:w-1/2">
                <h3 className="text-lg font-semibold text-white mb-4 sm:mb-6">Your Music Library</h3>
                
                <div className="grid grid-cols-2 sm:grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                  {/* Songs Stats */}
                  <div className={`p-4 sm:p-6 rounded-xl sm:rounded-2xl text-white bg-gradient-to-br ${
                    isGuestUser ? 'from-gray-600 to-gray-700' : 'from-blue-600 to-blue-700'
                  }`}>
                    <div className="flex items-center justify-between mb-3 sm:mb-4">
                      <div className={`p-2 sm:p-3 rounded-lg sm:rounded-xl ${isGuestUser ? 'bg-white bg-opacity-10' : 'bg-white bg-opacity-20'}`}>
                        <svg className="w-6 h-6 sm:w-8 sm:h-8" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
                        </svg>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl sm:text-3xl font-bold">{userSongs?.length || 0}</div>
                        <div className={`text-xs sm:text-sm ${isGuestUser ? 'text-gray-300' : 'text-blue-100'}`}>Songs</div>
                      </div>
                    </div>
                    <div className={`text-xs sm:text-sm ${isGuestUser ? 'text-gray-300' : 'text-blue-100'}`}>
                      Total tracks in your collection
                    </div>
                  </div>

                  {/* Playlists Stats */}
                  <div className={`p-4 sm:p-6 rounded-xl sm:rounded-2xl text-white bg-gradient-to-br ${
                    isGuestUser ? 'from-gray-600 to-gray-700' : 'from-purple-600 to-purple-700'
                  }`}>
                    <div className="flex items-center justify-between mb-3 sm:mb-4">
                      <div className={`p-2 sm:p-3 rounded-lg sm:rounded-xl ${isGuestUser ? 'bg-white bg-opacity-10' : 'bg-white bg-opacity-20'}`}>
                        <svg className="w-6 h-6 sm:w-8 sm:h-8" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z"/>
                        </svg>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl sm:text-3xl font-bold">{userPlaylists?.length || 0}</div>
                        <div className={`text-xs sm:text-sm ${isGuestUser ? 'text-gray-300' : 'text-purple-100'}`}>Playlists</div>
                      </div>
                    </div>
                    <div className={`text-xs sm:text-sm ${isGuestUser ? 'text-gray-300' : 'text-purple-100'}`}>
                      Curated collections you've created
                    </div>
                  </div>

                  {/* Total Duration Stats */}
                  <div className={`p-4 sm:p-6 rounded-xl sm:rounded-2xl text-white col-span-2 sm:col-span-1 lg:col-span-2 bg-gradient-to-br ${
                    isGuestUser ? 'from-gray-600 to-gray-700' : 'from-green-600 to-green-700'
                  }`}>
                    <div className="flex items-center justify-between mb-3 sm:mb-4">
                      <div className={`p-2 sm:p-3 rounded-lg sm:rounded-xl ${isGuestUser ? 'bg-white bg-opacity-10' : 'bg-white bg-opacity-20'}`}>
                        <svg className="w-6 h-6 sm:w-8 sm:h-8" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                        </svg>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl sm:text-3xl font-bold">
                          {userSongs?.reduce((total, song) => {
                            const duration = song.duration || "0:00";
                            const [minutes, seconds] = duration.split(':').map(Number);
                            return total + (minutes || 0) + ((seconds || 0) / 60);
                          }, 0).toFixed(0)} min
                        </div>
                        <div className={`text-xs sm:text-sm ${isGuestUser ? 'text-gray-300' : 'text-green-100'}`}>Total Music</div>
                      </div>
                    </div>
                    <div className={`text-xs sm:text-sm ${isGuestUser ? 'text-gray-300' : 'text-green-100'}`}>
                      Total duration of your music library
                    </div>
                  </div>
                </div>

                {/* Activity Timeline */}
                <div className="mt-6 sm:mt-8">
                  <h3 className="text-lg font-semibold text-white mb-4">Recent Activity</h3>
                  <div className="space-y-2 sm:space-y-3 max-h-64 sm:max-h-80 overflow-y-auto">
                    {userSongs?.slice(-3).reverse().map((song) => (
                      <div key={song.id} className="flex items-center space-x-3 p-3 bg-gray-700 rounded-lg">
                        <div className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0"></div>
                        <div className="flex-1 min-w-0">
                          <p className="text-white text-sm sm:text-base truncate">
                            Added "{song.name.replace(/\.[^/.]+$/, "")}"
                          </p>
                          <p className="text-gray-400 text-xs sm:text-sm">
                            {formatDate(song.createdAt)}
                          </p>
                        </div>
                      </div>
                    ))}
                    
                    {userPlaylists?.slice(-2).reverse().map((playlist) => (
                      <div key={`playlist-${playlist.id}`} className="flex items-center space-x-3 p-3 bg-gray-700 rounded-lg">
                        <div className="w-2 h-2 bg-purple-500 rounded-full flex-shrink-0"></div>
                        <div className="flex-1 min-w-0">
                          <p className="text-white text-sm sm:text-base truncate">
                            Created playlist "{playlist.name}"
                          </p>
                          <p className="text-gray-400 text-xs sm:text-sm">
                            {formatDate(playlist.createdAt)}
                          </p>
                        </div>
                      </div>
                    ))}

                    {(!userSongs || userSongs.length === 0) && (!userPlaylists || userPlaylists.length === 0) && (
                      <div className="text-center py-6 sm:py-8 text-gray-400">
                        <svg className="w-10 h-10 sm:w-12 sm:h-12 mx-auto mb-3 sm:mb-4 opacity-50" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                        </svg>
                        <p className="text-sm sm:text-base">No recent activity</p>
                        <p className="text-xs sm:text-sm mt-1">
                          {isGuestUser 
                            ? 'Sign up or log in to start uploading songs' 
                            : 'Start uploading songs to see your activity here'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {/* Bottom spacer for mobile */}
      <div className="h-8 sm:h-0"></div>
    </div>
  );
};

export default UserProfile;