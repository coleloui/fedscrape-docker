from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/postgres"
    API_PORT: int = 8000
    PORT: int = 8000  # Railway injects $PORT
    API_BASE_URL: str = "http://localhost:8000"

    REDIS_URL: str = "redis://localhost:6379"
    APP_ENV: str = ""  # set to "test" in CI to disable rate limiting during tests

    AWS_KEY: str = ""
    AWS_SECRET: str = ""
    AWS_REGION: str = ""
    S3_BUCKET: str = ""

    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "llama-3.3-70b-versatile"

    FRED_API_KEY: str = ""

    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    JWT_SECRET: str = "change-me-in-production"
    FRONTEND_URL: str = "http://localhost:5173"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
