/**
 * DTO barrel export
 */

export type {
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
  AuthUser,
  RefreshResponse,
  MeResponse,
  SessionListResponse,
  RevokeSessionResponse,
  LogoutResponse,
} from './auth.dto';

export type {
  CreateParticipantRequest,
  UpdateParticipantRequest,
  ParticipantResponse,
} from './participant.dto';

export type {
  CreatePrizeRequest,
  UpdatePrizeRequest,
  PrizeResponse,
  BulkDeletePrizesRequest,
  BulkDeletePrizesResponse,
} from './prize.dto';

export type { CreateDrawRequest, UpdateDrawStatusRequest, DrawResponse } from './draw.dto';

export type { QueueEntryResponse, QueueStateResponse, CallNextResponse } from './queue.dto';

export type { UpdateSettingsRequest, SettingsResponse } from './settings.dto';

export type {
  BoothConfigResponse,
  PublicPrize,
  CreateBoothParticipantRequest,
  BoothParticipantResponse,
  UploadPhotoRequest,
  UploadPhotoResponse,
  SpinRequest,
  SpinResponse,
  WinnerResponse,
  UpdateClaimStatusRequest,
} from './booth.dto';

export type { CreateEventRequest, UpdateEventRequest, EventResponse } from './event.dto';
export type { CreateBoothRequest, UpdateBoothRequest, BoothResponse } from './booth.dto';
export type {
  UserResponse,
  ListUsersQuery,
  CreateUserRequest,
  UpdateUserRequest,
  ResetPasswordRequest,
  ChangePasswordRequest,
} from './user.dto';

export type {
  CreateCompetitionRequest,
  UpdateCompetitionRequest,
  CreateTeamRequest,
  CreateCompetitionParticipantRequest,
  CreateCourtRequest,
  CreateMatchRequest,
  RecordScoreRequest,
  TimerRequest,
  CreateJudgeScoreRequest,
  CreateDisplayRequest,
} from './competition.dto';
export type {
  ImportTeamRow,
  ImportParticipantRow,
  ImportMatchRow,
  ImportRowProblem,
  ImportResult,
} from './competition.dto';
