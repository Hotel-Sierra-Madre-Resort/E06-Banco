from sqlalchemy.ext.asyncio import create_async_engine


def test_sqlalchemy_async_con_asyncpg_esta_disponible():
    # SQLAlchemy 2.1 solo instala greenlet con el extra [asyncio].
    motor = create_async_engine("postgresql+asyncpg://usuario:clave@postgres:5432/banco")

    assert motor.dialect.driver == "asyncpg"
