-- Idempotent seed script run on every AppHost start.
-- Uses a fixed GUID and MERGE so existing user data is never overwritten.

MERGE INTO [dbo].[Robot] AS target
USING (
    VALUES (
        CAST('0192b100-0000-7000-8000-000000000001' AS UNIQUEIDENTIFIER),
        N'Roomba 965',
        -- SHA-256 of placeholder development key; rotate in the UI before pairing real hardware.
        N'0000000000000000000000000000000000000000000000000000000000000000',
        N'irobot.local',
        250,
        150,
        SYSDATETIMEOFFSET(),
        N'seed'
    )
) AS source ([Id], [Name], [ApiKeyHash], [DirectHost], [MaxDriveSpeedMmPerSec], [MaxRecordSpeedMmPerSec], [CreatedAt], [CreatedBy])
ON target.[Id] = source.[Id]
WHEN NOT MATCHED BY TARGET THEN
    INSERT ([Id], [Name], [ApiKeyHash], [DirectHost], [MaxDriveSpeedMmPerSec], [MaxRecordSpeedMmPerSec], [CreatedAt], [CreatedBy])
    VALUES (source.[Id], source.[Name], source.[ApiKeyHash], source.[DirectHost], source.[MaxDriveSpeedMmPerSec], source.[MaxRecordSpeedMmPerSec], source.[CreatedAt], source.[CreatedBy]);
GO
