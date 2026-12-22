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

MERGE INTO [dbo].[Map] AS target
USING (
    VALUES (
        CAST('0192b100-0000-7000-8000-000000000101' AS UNIQUEIDENTIFIER),
        CAST('0192b100-0000-7000-8000-000000000001' AS UNIQUEIDENTIFIER),
        N'Ground floor',
        1,
        0.0,
        0.0,
        SYSDATETIMEOFFSET(),
        N'seed'
    )
) AS source ([Id], [RobotId], [Name], [Version], [DockX], [DockY], [CreatedAt], [CreatedBy])
ON target.[Id] = source.[Id]
WHEN NOT MATCHED BY TARGET THEN
    INSERT ([Id], [RobotId], [Name], [Version], [DockX], [DockY], [CreatedAt], [CreatedBy])
    VALUES (source.[Id], source.[RobotId], source.[Name], source.[Version], source.[DockX], source.[DockY], source.[CreatedAt], source.[CreatedBy]);
GO

MERGE INTO [dbo].[WorkArea] AS target
USING (
    VALUES (
        CAST('0192b100-0000-7000-8000-000000000201' AS UNIQUEIDENTIFIER),
        CAST('0192b100-0000-7000-8000-000000000101' AS UNIQUEIDENTIFIER),
        N'Living room',
        N'[[0,0],[3000,0],[3000,2500],[0,2500]]',
        N'Drawn',
        CAST(1 AS BIT),
        SYSDATETIMEOFFSET(),
        N'seed'
    )
) AS source ([Id], [MapId], [Name], [PolygonJson], [Source], [CleanByDefault], [CreatedAt], [CreatedBy])
ON target.[Id] = source.[Id]
WHEN NOT MATCHED BY TARGET THEN
    INSERT ([Id], [MapId], [Name], [PolygonJson], [Source], [CleanByDefault], [CreatedAt], [CreatedBy])
    VALUES (source.[Id], source.[MapId], source.[Name], source.[PolygonJson], source.[Source], source.[CleanByDefault], source.[CreatedAt], source.[CreatedBy]);
GO

UPDATE [dbo].[Robot]
SET [ActiveMapId] = CAST('0192b100-0000-7000-8000-000000000101' AS UNIQUEIDENTIFIER)
WHERE [Id] = CAST('0192b100-0000-7000-8000-000000000001' AS UNIQUEIDENTIFIER)
  AND [ActiveMapId] IS NULL;
GO
