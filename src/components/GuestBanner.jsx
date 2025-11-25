// components/GuestBanner.jsx
import React from 'react';

const GuestBanner = ({ onLogin }) => {
  return (
    <div className="bg-gradient-to-r from-blue-600 to-purple-600 text-white px-4 py-2 text-center relative">
      <p className="text-sm">
        🎵 You are using the <strong>Guest Account</strong>. 
        <button 
          onClick={onLogin}
          className="ml-2 underline hover:text-blue-200 transition-colors"
        >
          Click here to login 
        </button> 
        , or visit the profile section in the upper right corner.
      </p>
    </div>
  );
};

export default GuestBanner;