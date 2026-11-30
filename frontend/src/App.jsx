import { Navigate, Route, Routes } from 'react-router-dom'
import ChatWidget from './components/ChatWidget'
import Footer from './components/Footer'
import Navbar from './components/Navbar'
import ProtectedRoute from './components/ProtectedRoute'
import { ReminderCenter } from './components/reminders'
import AdminDashboard from './pages/AdminDashboard'
import Assistant from './pages/Assistant'
import DocumentInsight from './pages/DocumentInsight'
import Emergency from './pages/Emergency'
import Learn from './pages/Learn'
import Medications from './pages/Medications'
import VoiceAssistant from './pages/VoiceAssistant'
import CareTeam from './pages/CareTeam'
import Documents from './pages/Documents'
import HealthInfo from './pages/HealthInfo'
import Home from './pages/Home'
import Login from './pages/Login'
import MedicalHistory from './pages/MedicalHistory'
import NotFound from './pages/NotFound'
import PatientDashboard from './pages/PatientDashboard'
import Profile from './pages/Profile'
import Register from './pages/Register'
import VerifyPhone from './pages/VerifyPhone'
import WorkerDashboard from './pages/WorkerDashboard'
import WorkerPatientView from './pages/WorkerPatientView'

export default function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto w-full min-w-0 max-w-[1880px] flex-1 px-4 py-8 sm:px-6 lg:px-10">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-phone" element={<VerifyPhone />} />
          <Route path="/health-info" element={<HealthInfo />} />
          <Route path="/emergency" element={<Emergency />} />
          <Route path="/learn" element={<Learn />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/profile" element={<Profile />} />
          </Route>

          <Route element={<ProtectedRoute roles={['PATIENT']} />}>
            <Route path="/patient" element={<PatientDashboard />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/history" element={<MedicalHistory />} />
            <Route path="/care-team" element={<CareTeam />} />
            <Route path="/medications" element={<Medications />} />
          </Route>

          <Route element={<ProtectedRoute roles={['PATIENT', 'HEALTHCARE_WORKER']} />}>
            <Route path="/assistant" element={<Assistant />} />
            <Route path="/voice" element={<VoiceAssistant />} />
            <Route path="/documents/:documentId/explain" element={<DocumentInsight />} />
          </Route>

          <Route element={<ProtectedRoute roles={['HEALTHCARE_WORKER']} />}>
            <Route path="/worker" element={<WorkerDashboard />} />
            <Route path="/worker/patients/:patientId" element={<WorkerPatientView />} />
          </Route>

          <Route element={<ProtectedRoute roles={['ADMIN']} />}>
            <Route path="/admin" element={<AdminDashboard />} />
          </Route>

          <Route path="/dashboard" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
      <ChatWidget />
      <ReminderCenter />
    </div>
  )
}
